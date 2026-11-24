export type WorkOrderState =
  | 'draft'
  | 'quoted'
  | 'approved'
  | 'dispatched'
  | 'in_progress'
  | 'on_hold'
  | 'completed'
  | 'verified'
  | 'invoiced'
  | 'cancelled';

export type Priority = 'P1' | 'P2' | 'P3' | 'P4';

export interface UiWorkOrder {
  id: string;
  reference: string;
  title: string;
  description: string;
  propertyId: string;
  locationPath: string;
  priority: Priority;
  status: WorkOrderState;
  assignedSupplierId?: string;
  assignedSupplierName?: string;
  targetResponseAt: string;
  targetResolutionAt: string;
  slaBreached: boolean;
  holdReason?: string;
  estimatedCostCents?: number;
  createdAt: string;
}

export interface UiServiceRequest {
  id: string;
  reference: string;
  propertyId: string;
  locationPath: string;
  requesterName: string;
  requesterContact: string;
  title: string;
  description: string;
  priority: Priority;
  category: 'Plumbing' | 'Electrical' | 'HVAC' | 'Fire' | 'Lifts' | 'General';
  assetId?: string;
  createdAt: string;
  status: 'new' | 'triaged' | 'converted';
}

export interface UiComplianceDoc {
  id: string;
  type: 'public_liability' | 'workers_comp' | 'trade_licence' | 'wwc_child_safe';
  title: string;
  policyNumber: string;
  coverageCents?: number;
  expiresAt: string;
  status: 'valid' | 'expiring_soon' | 'expired';
}

export interface UiSupplier {
  id: string;
  tradingName: string;
  abn: string;
  category: 'Electrical' | 'Plumbing' | 'HVAC' | 'Fire Protection' | 'Cleaning';
  email: string;
  phone: string;
  complianceStatus: 'compliant' | 'warning' | 'non_compliant';
  isAssignable: boolean;
  childSafeVerified: boolean;
  bankAccountMasked: string; // e.g. "•••• 4819"
  bsb: string;
  documents: UiComplianceDoc[];
}

export interface UiAuditEvent {
  id: string;
  sequenceNumber: number;
  eventType: string;
  entityType: string;
  entityId: string;
  actorId: string;
  occurredAt: string;
  hash: string;
  prevHash: string;
  payloadRedacted: Record<string, unknown>;
  verified: boolean;
}

export const INITIAL_WORK_ORDERS: UiWorkOrder[] = [
  {
    id: 'wo-101',
    reference: 'WO-2026-00101',
    title: 'Main Lobby Lift Car 1 Entrapment / Door Sticking',
    description: 'Lift car 1 doors failing to close completely on Ground Floor.',
    propertyId: 'prop-horizon-tower',
    locationPath: 'horizon.tower_a.ground.lift1',
    priority: 'P1',
    status: 'in_progress',
    assignedSupplierId: 'sup-apex-elevators',
    assignedSupplierName: 'Apex Lift Engineering',
    targetResponseAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
    targetResolutionAt: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
    slaBreached: false,
    estimatedCostCents: 125000,
    createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
  },
  {
    id: 'wo-102',
    reference: 'WO-2026-00102',
    title: 'Car Park B2 Drainage Sump Pump Alarm',
    description: 'High water level alarm triggered on secondary stormwater sump pump.',
    propertyId: 'prop-horizon-tower',
    locationPath: 'horizon.basement_2.sump_room',
    priority: 'P2',
    status: 'dispatched',
    assignedSupplierId: 'sup-swift-plumbing',
    assignedSupplierName: 'Swift Hydraulic Services',
    targetResponseAt: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
    targetResolutionAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    slaBreached: false,
    estimatedCostCents: 85000,
    createdAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
  },
  {
    id: 'wo-103',
    reference: 'WO-2026-00103',
    title: 'Level 14 Chilled Water Fan Coil Unit Noisy Bearing',
    description: 'Tenants report grinding noise from FCU-1402 during peak cooling cycle.',
    propertyId: 'prop-docklands-plaza',
    locationPath: 'docklands.commercial.lvl14.fcu2',
    priority: 'P3',
    status: 'quoted',
    assignedSupplierId: 'sup-cooltech-air',
    assignedSupplierName: 'CoolTech HVAC Solutions',
    targetResponseAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    targetResolutionAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
    slaBreached: false,
    estimatedCostCents: 45000,
    createdAt: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
  },
  {
    id: 'wo-104',
    reference: 'WO-2026-00104',
    title: 'Annual Fire Damper Mechanical Inspection (PPM)',
    description: 'Mandatory 52-week preventive maintenance check of all 48 fire dampers.',
    propertyId: 'prop-horizon-tower',
    locationPath: 'horizon.tower_a.risers',
    priority: 'P3',
    status: 'completed',
    assignedSupplierId: 'sup-fire-safe',
    assignedSupplierName: 'FireSafe Protection NSW',
    targetResponseAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    targetResolutionAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    slaBreached: false,
    estimatedCostCents: 320000,
    createdAt: new Date(Date.now() - 72 * 3600 * 1000).toISOString(),
  },
];

export const INITIAL_SUPPLIERS: UiSupplier[] = [
  {
    id: 'sup-apex-elevators',
    tradingName: 'Apex Lift Engineering Pty Ltd',
    abn: '51 824 753 109',
    category: 'Electrical',
    email: 'dispatch@apexlifts.com.au',
    phone: '1300 555 342',
    complianceStatus: 'compliant',
    isAssignable: true,
    childSafeVerified: true,
    bankAccountMasked: '•••• 7712',
    bsb: '082-057',
    documents: [
      {
        id: 'doc-1',
        type: 'public_liability',
        title: 'Public & Products Liability $20M',
        policyNumber: 'QBE-PL-883921',
        coverageCents: 2000000000,
        expiresAt: '2027-06-30',
        status: 'valid',
      },
      {
        id: 'doc-2',
        type: 'trade_licence',
        title: 'Electrical Contractor Licence',
        policyNumber: 'EC-449102-NSW',
        expiresAt: '2028-01-15',
        status: 'valid',
      },
      {
        id: 'doc-3',
        type: 'wwc_child_safe',
        title: 'NSW Working With Children Check Verification',
        policyNumber: 'WWC0849201E',
        expiresAt: '2027-11-20',
        status: 'valid',
      },
    ],
  },
  {
    id: 'sup-swift-plumbing',
    tradingName: 'Swift Hydraulic Services Pty Ltd',
    abn: '32 109 443 821',
    category: 'Plumbing',
    email: 'admin@swiftplumbing.com.au',
    phone: '02 9840 2200',
    complianceStatus: 'compliant',
    isAssignable: true,
    childSafeVerified: true,
    bankAccountMasked: '•••• 9140',
    bsb: '062-111',
    documents: [
      {
        id: 'doc-4',
        type: 'public_liability',
        title: 'Commercial Liability $20M',
        policyNumber: 'ALL-PL-992104',
        coverageCents: 2000000000,
        expiresAt: '2027-04-10',
        status: 'valid',
      },
      {
        id: 'doc-5',
        type: 'trade_licence',
        title: 'Master Plumber Licence',
        policyNumber: 'PL-88391-NSW',
        expiresAt: '2027-09-01',
        status: 'valid',
      },
    ],
  },
  {
    id: 'sup-cooltech-air',
    tradingName: 'CoolTech HVAC Solutions',
    abn: '88 412 873 990',
    category: 'HVAC',
    email: 'service@cooltechair.com.au',
    phone: '02 8765 4321',
    complianceStatus: 'warning',
    isAssignable: true,
    childSafeVerified: false,
    bankAccountMasked: '•••• 3328',
    bsb: '032-000',
    documents: [
      {
        id: 'doc-6',
        type: 'public_liability',
        title: 'Public Liability $10M',
        policyNumber: 'CGU-PL-119284',
        coverageCents: 1000000000,
        expiresAt: new Date(Date.now() + 14 * 86400 * 1000).toISOString().split('T')[0] ?? '2026-12-31',
        status: 'expiring_soon',
      },
      {
        id: 'doc-7',
        type: 'trade_licence',
        title: 'Refrigeration & Air Conditioning Licence',
        policyNumber: 'RAC-10928-NSW',
        expiresAt: '2027-10-30',
        status: 'valid',
      },
    ],
  },
  {
    id: 'sup-rapid-spark',
    tradingName: 'Rapid Spark Electrical Pty Ltd',
    abn: '91 702 331 445',
    category: 'Electrical',
    email: 'ops@rapidspark.com.au',
    phone: '02 9110 5544',
    complianceStatus: 'non_compliant',
    isAssignable: false,
    childSafeVerified: false,
    bankAccountMasked: '•••• 6651',
    bsb: '082-901',
    documents: [
      {
        id: 'doc-8',
        type: 'public_liability',
        title: 'Public Liability Insurance ($20M)',
        policyNumber: 'ZUR-PL-009182',
        coverageCents: 2000000000,
        expiresAt: '2026-01-01', // Expired
        status: 'expired',
      },
    ],
  },
];

export interface UiNotification {
  id: string;
  type: 'email' | 'sms' | 'in_app';
  recipient: string;
  title: string;
  message: string;
  sentAt: string;
  read: boolean;
}

export const INITIAL_NOTIFICATIONS: UiNotification[] = [
  {
    id: 'notif-1',
    type: 'email',
    recipient: 'dispatch@apexlifts.com.au',
    title: 'Work Order Dispatched: WO-2026-00101',
    message: 'Contractor assigned to Main Lobby Lift Car 1 Entrapment (Priority: P1, SLA: 4h).',
    sentAt: new Date(Date.now() - 3600 * 3000).toISOString(),
    read: false,
  },
  {
    id: 'notif-2',
    type: 'sms',
    recipient: '+61 400 987 654 (Building Manager)',
    title: 'SMS Alert: P1 Emergency Sump Alarm',
    message: 'High water level alarm triggered at Horizon Tower Basement 2. Work order WO-2026-00102 dispatched.',
    sentAt: new Date(Date.now() - 3600 * 2000).toISOString(),
    read: false,
  },
  {
    id: 'notif-3',
    type: 'email',
    recipient: 'sarah.j@horizonowners.com.au',
    title: 'Service Request Ingested (SR-901)',
    message: 'Your service request has been triaged. Target resolution response within 4 hours.',
    sentAt: new Date(Date.now() - 3600 * 4000).toISOString(),
    read: true,
  },
];

export const INITIAL_AUDIT_EVENTS: UiAuditEvent[] = [
  {
    id: 'aud-001',
    sequenceNumber: 1,
    eventType: 'service_request.created',
    entityType: 'service_request',
    entityId: 'sr-901',
    actorId: 'usr-tenant-102',
    occurredAt: new Date(Date.now() - 3600 * 4 * 1000).toISOString(),
    hash: 'a1f8c2e9d3b4a567f8901234567890abcdef1234567890abcdef1234567890ab',
    prevHash: '0000000000000000000000000000000000000000000000000000000000000000',
    payloadRedacted: {
      title: 'Lift car 1 doors sticking',
      priority: 'P1',
      location: 'horizon.tower_a.ground.lift1',
    },
    verified: true,
  },
  {
    id: 'aud-002',
    sequenceNumber: 2,
    eventType: 'work_order.created_from_request',
    entityType: 'work_order',
    entityId: 'wo-101',
    actorId: 'usr-fm-manager-01',
    occurredAt: new Date(Date.now() - 3600 * 3.5 * 1000).toISOString(),
    hash: 'b2e7d4c1f9a8b654e3210987654321fedcba0987654321fedcba0987654321fe',
    prevHash: 'a1f8c2e9d3b4a567f8901234567890abcdef1234567890abcdef1234567890ab',
    payloadRedacted: {
      workOrderId: 'wo-101',
      slaResponseTarget: '4 hours',
      priority: 'P1',
    },
    verified: true,
  },
  {
    id: 'aud-003',
    sequenceNumber: 3,
    eventType: 'work_order.dispatched',
    entityType: 'work_order',
    entityId: 'wo-101',
    actorId: 'usr-fm-manager-01',
    occurredAt: new Date(Date.now() - 3600 * 3 * 1000).toISOString(),
    hash: 'c3f6e5d2a1b9c876f5432109876543210abcdef1234567890abcdef123456789',
    prevHash: 'b2e7d4c1f9a8b654e3210987654321fedcba0987654321fedcba0987654321fe',
    payloadRedacted: {
      supplierId: 'sup-apex-elevators',
      complianceVerified: true,
      childSafeValidated: true,
    },
    verified: true,
  },
  {
    id: 'aud-004',
    sequenceNumber: 4,
    eventType: 'work_order.in_progress',
    entityType: 'work_order',
    entityId: 'wo-101',
    actorId: 'usr-contractor-tech-07',
    occurredAt: new Date(Date.now() - 3600 * 1 * 1000).toISOString(),
    hash: 'd4a5b6c7d8e9f0123456789abcdef0123456789abcdef0123456789abcdef012',
    prevHash: 'c3f6e5d2a1b9c876f5432109876543210abcdef1234567890abcdef123456789',
    payloadRedacted: {
      technicianOnSite: true,
      gpsGeoVerified: true,
    },
    verified: true,
  },
];
