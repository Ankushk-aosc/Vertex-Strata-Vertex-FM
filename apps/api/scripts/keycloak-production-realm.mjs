// SF-13: builds or checks the production Keycloak realm (see production-realm.mjs for what changes and why).
//   pnpm auth:production-realm --strata-url https://strata.<domain> --fm-url https://fm.<domain> --out vertex-realm.production.json
//   pnpm auth:production-realm --check vertex-realm.production.json
// Exit code 1 (with every problem listed) when the result or the checked file is not fit for a deployed Keycloak.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildProductionRealm, checkProductionRealm } from './production-realm.mjs';

const { values } = parseArgs({
  options: {
    'strata-url': { type: 'string' },
    'fm-url': { type: 'string' },
    out: { type: 'string' },
    from: { type: 'string' },
    check: { type: 'string' },
  },
});

function fail(lines) {
  console.error(lines.map((l) => `  - ${l}`).join('\n'));
  process.exit(1);
}

if (values.check) {
  const problems = checkProductionRealm(JSON.parse(readFileSync(resolve(values.check), 'utf8')));
  if (problems.length) {
    console.error(`${values.check} must not be imported into a deployed Keycloak:`);
    fail(problems);
  }
  console.info(`${values.check}: no development values found`);
} else {
  if (!values['strata-url'] || !values['fm-url'] || !values.out) {
    fail(['usage: --strata-url https://strata.<domain> --fm-url https://fm.<domain> --out <file>  |  --check <file>']);
  }
  const from = values.from ? resolve(values.from) : fileURLToPath(new URL('../../../infra/keycloak/vertex-realm.json', import.meta.url));
  const realm = buildProductionRealm(JSON.parse(readFileSync(from, 'utf8')), { strataUrl: values['strata-url'], fmUrl: values['fm-url'] });
  const problems = checkProductionRealm(realm);
  if (problems.length) fail(problems);
  writeFileSync(resolve(values.out), `${JSON.stringify(realm, null, 2)}\n`);
  console.info(`wrote ${values.out}; set the client secrets in Keycloak after import (none are in the file)`);
}
