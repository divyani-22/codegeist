import { kvs } from '@forge/kvs';
import { addRemoteLink, adfDoc, createIssue, findIssuesByLabel, pickIssueTypeId } from './jiraService';
import { createPageInFirstWritableSpace, findPageByTitle, listCandidateSpaceKeys, modelCardHtml, type ModelCardSpec } from './confluenceService';
import type { SeedResult } from '../types/diagnostics';

const DEMO_LABEL = 'modelaudit-demo';

interface Scenario {
  id: string;
  card: ModelCardSpec;
  summary: string;
  description: string[];
  labels: string[];
}

const SCENARIOS: Scenario[] = [
  {
    id: 'fraudshield',
    card: {
      modelName: 'FraudShield', version: 'v2.4', subtitle: 'Real-Time Transaction Classifier',
      sla: { minPrecision: '0.90', maxPsi: '0.20', maxNull: '2.0%', owner: 'Fraud ML Team', previous: 'v2.3.1', lastTrained: '2026-10-28' },
      features: [
        ['amount', 'numeric', 'Transaction amount in USD'], ['account_age_days', 'numeric', 'Days since account creation'],
        ['txn_velocity_1h', 'numeric', 'Transactions by this account in the last hour'], ['device_risk', 'numeric', 'Device reputation score'],
        ['zip_code', 'categorical', 'Billing ZIP code supplied by the client app'], ['os_version', 'categorical', 'Client operating system'],
        ['region', 'categorical', 'Account region'], ['payment_channel', 'categorical', 'card, wallet or bank_transfer'],
        ['user_tier', 'categorical', 'standard, premium or business'],
      ],
      versions: [
        ['v2.4', '2026-11-18', 'Retrained on Q3 data; new device_risk feature'],
        ['v2.3.1', '2026-09-02', 'Stable baseline; threshold tuning'],
        ['v2.3', '2026-08-11', 'Added payment_channel'],
      ],
    },
    summary: '[ML-ALERT] FraudShield v2.4 precision dropped 9.2% post-release',
    description: [
      'Production precision for FraudShield v2.4 fell from 0.93 to 0.85 after the 18 Nov release. Fraud analysts report a spike in false positives on card-not-present transactions.',
      'Alert source: weekly precision monitor. Model Card thresholds require precision ≥ 0.90.',
      'Assign to ModelAudit to run drift and cohort diagnostics against the Model Card.',
    ],
    labels: [DEMO_LABEL, 'ml-alert'],
  },
  {
    id: 'churnguard',
    card: {
      modelName: 'ChurnGuard', version: 'v1.8', subtitle: 'Subscription Churn Propensity',
      sla: { minPrecision: '0.80', maxPsi: '0.20', maxNull: '2.0%', owner: 'Growth Analytics', previous: 'v1.7.2', lastTrained: '2026-09-30' },
      features: [
        ['monthly_price', 'numeric', 'Plan price in USD'], ['tenure_months', 'numeric', 'Months since signup'],
        ['support_tickets_90d', 'numeric', 'Support tickets in last 90 days'], ['usage_hours', 'numeric', 'Weekly product usage'],
        ['region', 'categorical', 'Billing region'], ['plan', 'categorical', 'basic, pro or enterprise'],
        ['acquisition_channel', 'categorical', 'Signup source'], ['billing_cycle', 'categorical', 'monthly or annual'],
      ],
      versions: [['v1.8', '2026-10-05', 'Added billing_cycle'], ['v1.7.2', '2026-07-21', 'Stable baseline']],
    },
    summary: '[ML-DRIFT] ChurnGuard v1.8 revenue forecast diverging in APAC region',
    description: [
      'Finance reports the churn-adjusted revenue forecast for APAC is diverging from actuals since the regional repricing last month.',
      'Suspected covariate shift in plan pricing. Please verify against the Model Card thresholds.',
    ],
    labels: [DEMO_LABEL, 'ml-drift'],
  },
  {
    id: 'creditrank',
    card: {
      modelName: 'CreditRank', version: 'v3.1', subtitle: 'Applicant Credit Ranking',
      sla: { minPrecision: '0.85', maxPsi: '0.20', maxNull: '2.0%', owner: 'Risk Modeling', previous: 'v3.0.4', lastTrained: '2026-08-15' },
      features: [
        ['income_k', 'numeric', 'Annual income in thousands'], ['debt_to_income', 'numeric', 'Debt-to-income ratio'],
        ['credit_history_years', 'numeric', 'Length of credit history'], ['open_accounts', 'numeric', 'Open credit accounts'],
        ['region', 'categorical', 'Applicant region'], ['employment', 'categorical', 'Employment status'], ['channel', 'categorical', 'Application channel'],
      ],
      versions: [['v3.1', '2026-08-20', 'Recalibrated scores'], ['v3.0.4', '2026-05-10', 'Stable baseline']],
    },
    summary: '[ML-CHECK] CreditRank v3.1 weekly automated health verification',
    description: ['Scheduled weekly verification of CreditRank v3.1 against its Model Card. No incident reported; confirm the model is within SLA.'],
    labels: [DEMO_LABEL, 'ml-check'],
  },
];

interface SeedRecord {
  cards: Record<string, { id: string; url: string; title: string }>;
  issues: Record<string, { key: string; summary: string }>;
}

const seedKey = (projectKey: string) => `seed:${projectKey}`;

/**
 * Idempotent: Confluence pages are found by title, Jira issues by the `modelaudit-demo` label + summary,
 * so a second click (or a lost kvs record) never creates duplicates.
 */
export async function seedDemoWorkspace(projectKey: string, siteUrl: string): Promise<SeedResult> {
  const notes: string[] = [];
  let spaces = await listCandidateSpaceKeys();
  const record: SeedRecord = (await kvs.get<SeedRecord>(seedKey(projectKey))) ?? { cards: {}, issues: {} };
  let created = false;

  for (const s of SCENARIOS) {
    const title = `Model Card: ${s.card.modelName} ${s.card.version} — ${s.card.subtitle}`;
    const existing = await findPageByTitle(title);
    if (existing) {
      record.cards[s.id] = { ...existing, title };
    } else {
      const page = await createPageInFirstWritableSpace(spaces, title, modelCardHtml(s.card));
      spaces = [page.spaceKey, ...spaces.filter((k) => k !== page.spaceKey)]; // keep the cards together
      record.cards[s.id] = { id: page.id, url: page.url, title };
      created = true;
    }
  }

  const present = await findIssuesByLabel(projectKey, DEMO_LABEL);
  const issueTypeId = await pickIssueTypeId(projectKey);
  for (const s of SCENARIOS) {
    const card = record.cards[s.id];
    const found = present.find((i) => i.summary === s.summary);
    if (found) {
      record.issues[s.id] = found;
      continue;
    }
    const issue = await createIssue(
      projectKey, issueTypeId, s.summary,
      adfDoc(...s.description, [{ text: 'Model Card: ' }, { text: card.title, href: card.url }]),
      s.labels,
    );
    try {
      await addRemoteLink(issue.key, card.url, card.title);
    } catch {
      notes.push(`Created ${issue.key} but could not add its Model Card link.`);
    }
    record.issues[s.id] = { key: issue.key, summary: s.summary };
    created = true;
  }

  await kvs.set(seedKey(projectKey), record);
  const base = siteUrl.replace(/\/$/, '');
  return {
    created,
    modelCards: SCENARIOS.map((s) => ({ title: record.cards[s.id].title, url: record.cards[s.id].url })),
    issues: SCENARIOS.map((s) => ({
      key: record.issues[s.id].key,
      summary: s.summary,
      url: `${base}/browse/${record.issues[s.id].key}`,
      modelCardUrl: record.cards[s.id].url,
      scenario: s.id,
    })),
    notes,
  };
}

export async function getSeedRecord(projectKey: string) {
  return kvs.get<SeedRecord>(seedKey(projectKey));
}
