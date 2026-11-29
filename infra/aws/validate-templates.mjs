#!/usr/bin/env node
// Structural checks for the CloudFormation templates in infra/aws/cloudformation (DEP-01). Not a replacement for
// cfn-lint (run in CI, .github/workflows/infra.yml) or the CloudFormation service's own validation; it catches the
// mistakes that only show up at deploy time across stacks:
//   - no null values (an unquoted comma inside a { } map);
//   - every Ref / GetAtt / Sub variable / Condition points at something that exists in the template;
//   - every cross-stack ImportValue matches an Export of the stack it names (by the *Stack parameter);
//   - stateful resources keep DeletionPolicy and UpdateReplacePolicy Retain;
//   - S3 buckets block public access, encrypt, version, and deny non-TLS access;
//   - no security group rule opens a literal 0.0.0.0/0; no plaintext secret-looking container environment;
//   - the template fits the 51,200-byte inline limit and carries the aws-cloudformation@3 marker.
// Usage: node infra/aws/validate-templates.mjs   (exit 1 on any problem)
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// `yaml` is a workspace dependency of @vertex/api; resolve it from there so this script needs no install.
const require = createRequire(join(here, '../../apps/api/package.json'));
const YAML = require('yaml');

const dir = process.argv[2] ?? join(here, 'cloudformation');
const INTRINSICS = ['Ref', 'GetAtt', 'Sub', 'ImportValue', 'If', 'Equals', 'Not', 'And', 'Or', 'Join', 'Split', 'Select', 'GetAZs', 'Cidr', 'FindInMap', 'Base64', 'Condition'];
// CloudFormation short-form tags (!Ref, !Sub, ...) become their long form ({ Ref }, { 'Fn::Sub' }, ...). yaml needs
// one definition per node kind (scalar, sequence, mapping).
const tags = INTRINSICS.flatMap((name) => {
  const key = name === 'Ref' || name === 'Condition' ? name : `Fn::${name}`;
  return [
    { tag: `!${name}`, resolve: (s) => ({ [key]: name === 'GetAtt' ? String(s).split('.') : s }) },
    { tag: `!${name}`, collection: 'seq', resolve: (seq) => ({ [key]: seq.toJSON() }) },
    { tag: `!${name}`, collection: 'map', resolve: (map) => ({ [key]: map.toJSON() }) },
  ];
});

const PSEUDO = new Set(['AWS::Region', 'AWS::AccountId', 'AWS::StackName', 'AWS::Partition', 'AWS::URLSuffix', 'AWS::StackId', 'AWS::NoValue']);
const STATEFUL = new Set(['AWS::RDS::DBInstance', 'AWS::S3::Bucket', 'AWS::ElastiCache::ReplicationGroup', 'AWS::SecretsManager::Secret', 'AWS::ECR::Repository', 'AWS::Logs::LogGroup']);
// Which template each *Stack parameter refers to.
const STACK_PARAM = { NetworkStack: 'vertex-network.yaml', DataStack: 'vertex-data.yaml', EcrStack: 'vertex-ecr.yaml', ServicesStack: 'vertex-services.yaml' };

const problems = [];
const templates = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()) {
  const text = readFileSync(join(dir, file), 'utf8');
  const doc = YAML.parse(text, { customTags: tags, uniqueKeys: true });
  templates[file] = { doc, bytes: Buffer.byteLength(text) };
}

function walk(node, visit, path = []) {
  if (Array.isArray(node)) node.forEach((n, i) => walk(n, visit, [...path, i]));
  else if (node && typeof node === 'object') {
    visit(node, path);
    for (const [k, v] of Object.entries(node)) walk(v, visit, [...path, k]);
  }
}

// Exports per template, as name templates relative to the stack ("${AWS::StackName}-X" → "X").
const exportsOf = {};
for (const [file, { doc }] of Object.entries(templates)) {
  exportsOf[file] = new Set(Object.values(doc.Outputs ?? {}).map((o) => o.Export?.Name?.['Fn::Sub']).filter(Boolean).map((n) => n.replace('${AWS::StackName}-', '')));
}

for (const [file, { doc, bytes }] of Object.entries(templates)) {
  const p = (msg) => problems.push(`${file}: ${msg}`);
  const params = new Set(Object.keys(doc.Parameters ?? {}));
  const resources = doc.Resources ?? {};
  const names = new Set([...params, ...Object.keys(resources)]);
  const conditions = new Set(Object.keys(doc.Conditions ?? {}));

  if (bytes > 51200) p(`${bytes} bytes; over the 51,200-byte inline template limit`);
  if (doc.Metadata?.AWSToolsMetrics?.AWSAgentToolkit !== 'aws-cloudformation@3') p('missing Metadata.AWSToolsMetrics.AWSAgentToolkit marker');
  if (!doc.Description || Buffer.byteLength(doc.Description) > 1024) p('Description missing or over 1,024 bytes');

  // A comma inside an unquoted value in a { flow, map } splits it into extra keys with null values.
  walk(doc, (node, path) => {
    for (const [k, v] of Object.entries(node)) if (v === null) p(`null value at ${[...path, k].join('.')} (unquoted comma in a { } map?)`);
  });
  walk(doc, (node, path) => {
    if ('Ref' in node && typeof node.Ref === 'string' && !names.has(node.Ref) && !PSEUDO.has(node.Ref)) p(`Ref to unknown ${node.Ref} at ${path.join('.')}`);
    if ('Fn::GetAtt' in node) {
      const target = Array.isArray(node['Fn::GetAtt']) ? node['Fn::GetAtt'][0] : String(node['Fn::GetAtt']).split('.')[0];
      if (!resources[target]) p(`GetAtt on unknown resource ${target} at ${path.join('.')}`);
    }
    if ('Fn::If' in node && !conditions.has(node['Fn::If'][0])) p(`If on unknown condition ${node['Fn::If'][0]}`);
    if ('Condition' in node && typeof node.Condition === 'string' && path.length !== 2 && !conditions.has(node.Condition)) p(`unknown condition ${node.Condition}`);
    if ('Fn::Sub' in node) {
      const [str, vars] = Array.isArray(node['Fn::Sub']) ? node['Fn::Sub'] : [node['Fn::Sub'], {}];
      for (const [, v] of String(str).matchAll(/\$\{([^}!]+)\}/g)) {
        const base = v.split('.')[0];
        if (!PSEUDO.has(v) && !names.has(base) && !(vars && base in vars)) p(`Sub variable \${${v}} is not a parameter or resource (${path.join('.')})`);
      }
    }
    if ('Fn::ImportValue' in node) {
      const sub = node['Fn::ImportValue']['Fn::Sub'];
      const m = typeof sub === 'string' && sub.match(/^\$\{(\w+Stack)\}-(\w+)$/);
      if (!m) p(`ImportValue not in the \${<X>Stack}-<Name> form at ${path.join('.')}`);
      else if (!params.has(m[1])) p(`ImportValue uses undeclared parameter ${m[1]}`);
      else if (!exportsOf[STACK_PARAM[m[1]]]?.has(m[2])) p(`ImportValue ${m[2]} is not exported by ${STACK_PARAM[m[1]]}`);
    }
  });

  for (const [name, r] of Object.entries(resources)) {
    if (r.Condition && !conditions.has(r.Condition)) p(`${name}: unknown condition ${r.Condition}`);
    for (const dep of [r.DependsOn ?? []].flat()) if (!resources[dep]) p(`${name}: DependsOn unknown ${dep}`);
    if (STATEFUL.has(r.Type) && (r.DeletionPolicy !== 'Retain' || r.UpdateReplacePolicy !== 'Retain')) p(`${name} (${r.Type}) must be DeletionPolicy and UpdateReplacePolicy Retain`);
    const props = r.Properties ?? {};
    if (r.Type === 'AWS::S3::Bucket') {
      const pab = props.PublicAccessBlockConfiguration ?? {};
      if (!['BlockPublicAcls', 'BlockPublicPolicy', 'IgnorePublicAcls', 'RestrictPublicBuckets'].every((k) => pab[k] === true)) p(`${name}: public access block incomplete`);
      if (!props.BucketEncryption) p(`${name}: no BucketEncryption`);
      if (props.VersioningConfiguration?.Status !== 'Enabled') p(`${name}: versioning not enabled`);
      const policy = Object.values(resources).find((x) => x.Type === 'AWS::S3::BucketPolicy' && x.Properties?.Bucket?.Ref === name);
      if (!JSON.stringify(policy ?? {}).includes('aws:SecureTransport')) p(`${name}: no bucket policy denying non-TLS access`);
    }
    if (r.Type === 'AWS::EC2::SecurityGroupIngress' && (props.CidrIp === '0.0.0.0/0' || props.CidrIpv6 === '::/0')) p(`${name}: open to the internet`);
    if (r.Type === 'AWS::EC2::SecurityGroup' && JSON.stringify(props.SecurityGroupIngress ?? []).includes('0.0.0.0/0')) p(`${name}: open to the internet`);
    if (r.Type === 'AWS::ECS::TaskDefinition') {
      for (const c of props.ContainerDefinitions ?? []) {
        for (const e of c.Environment ?? []) {
          if (/PASSWORD|SECRET|TOKEN|_KEY$/.test(e.Name) && typeof e.Value === 'string') p(`${name}/${c.Name}: ${e.Name} is a plaintext environment value; use Secrets`);
        }
        for (const s of c.Secrets ?? []) if (typeof s.ValueFrom === 'string') p(`${name}/${c.Name}: ${s.Name} ValueFrom is a literal`);
      }
    }
    if (r.Type === 'AWS::RDS::DBInstance') {
      if (props.PubliclyAccessible !== false) p(`${name}: must not be publicly accessible`);
      if (props.StorageEncrypted !== true) p(`${name}: storage not encrypted`);
      if ('MasterUserPassword' in props) p(`${name}: use ManageMasterUserPassword, not a password property`);
    }
    if (r.Type === 'AWS::ElastiCache::ReplicationGroup' && !(props.TransitEncryptionEnabled && props.AtRestEncryptionEnabled)) p(`${name}: encryption in transit and at rest required`);
  }
  for (const [name, def] of Object.entries(doc.Parameters ?? {})) {
    if (/password|secret|token/i.test(name) && !def.NoEcho) p(`parameter ${name} looks secret; use Secrets Manager`);
  }
}

// Listener rule priorities must be unique on the shared HTTPS listener (services stack + each web stack).
const priorities = [];
for (const [file, { doc }] of Object.entries(templates)) {
  for (const [name, r] of Object.entries(doc.Resources ?? {})) {
    if (r.Type !== 'AWS::ElasticLoadBalancingV2::ListenerRule') continue;
    const pr = r.Properties.Priority;
    const values = typeof pr === 'number' ? [pr] : pr['Fn::If'].slice(1);
    for (const v of values) priorities.push([v, `${file}/${name}`]);
  }
}
const seen = new Map();
for (const [v, where] of priorities) {
  if (seen.has(v)) problems.push(`listener rule priority ${v} used by ${seen.get(v)} and ${where}`);
  seen.set(v, where);
}

const summary = Object.entries(templates).map(([f, t]) => `${f} ${t.bytes}B ${Object.keys(t.doc.Resources).length} resources`);
console.info(summary.join('\n'));
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.info('\nvalidate-templates: all checks passed');
