export const jiraAccountsByEmail: Record<string, readonly string[]> = {
  'yonathanputra7@gmail.com': ['712020:b2fd7bec-b77a-4a04-addd-6d5ae17aca46'],
  'bagusprima09@gmail.com': ['6420f7b61273131f2ae2eafc'],
  'hudsonkarana86@gmail.com': [
    '712020:c48c00f7-cd1a-4485-aad5-3fb786fbdc9b',
    '5f0085442a72950bbfc2ee0f',
  ],
  'ficky@timtekno.id': [
    '712020:a1aef6c0-ab59-46d1-9b42-b20835820e2c',
    '557058:88fed3b2-bff4-46da-b9b7-6a1af0e34945',
  ],
  'faridcenreng72@gmail.com': ['712020:12e4e3de-bb2e-4f6e-8aec-04e815971c15'],
  'daniel@timtekno.id': [
    '712020:cd4c3263-e78d-4e8d-9f86-5e93b14369b0',
    '712020:05de67d6-7011-47a7-bca5-59bcefd4c0c5',
  ],
  'mahendrabima278@gmail.com': ['712020:a07d2f4f-931d-48f6-8b80-75f9567e7954'],
  'finsa.cahya13@gmail.com': ['5d95780c1d47a50c34d51ade'],
  'gufronnewbiners@gmail.com': ['712020:4a4b1e4a-0fe3-4630-83c1-e99c612e8d96'],
  'firosyanammar14@gmail.com': ['712020:6a9116c6-9e17-43fb-ab17-f555344d32eb'],
  'rezaalinirwansyah@gmail.com': ['712020:a172c65f-77a5-449b-8e47-24d61aeddbad'],
  'achmadnofal95@gmail.com': ['60e56a0fbd7f5d0068a4ae9d'],
};

// Issue payloads can report departed users as active. Use reviewed IDs for assignments only.
const jiraDevAssignees = [
  '712020:36637c53-6b4c-4af9-b554-3798b3ae75a9', // Jira Triage Agent
  '5f0ffa3e4c7d53001aca3267',
  '712020:b4b33806-3263-4479-8d93-7f26528e76f5',
  '61a40062b43d5b006a3ff6fa',
  '712020:82768def-9fd3-44c4-8f75-a2da4676fde8',
  '63dab025491b20ef64b8a454',
  '712020:a54b7c58-f78f-4af6-8c08-5cc9a4eb08d2',
  '70121:a48e4c86-b433-47c4-8dea-72eb5ac41bc5',
  '712020:2a4802b2-0008-4636-8916-ef0e45415c0f',
  '712020:6a55b429-9bca-429c-8471-22b2755df826',
  '712020:7865f277-07bd-4d01-8941-56a9fe97af95',
  '712020:7af63ec1-b13d-41cd-b804-ce1792788d1f',
  '712020:92e30200-6057-4180-aaf7-0c813f83912d',
  '70121:2ec875c5-f4b4-467a-beef-455c1921c7f6',
  '712020:397c2848-41b3-4130-a925-90c6a43325b4',
  '557058:f6735f76-df46-4733-888c-cf5b20720fe8',
  '712020:6b836410-514a-4dd9-879e-bc4ce9530f8d',
  '5fa2ecb2248fc30078b48041',
  '712020:3a813381-8cf2-411b-97ac-90c75078a042',
  '712020:6b3a75bc-bbf5-4dbe-9fc7-7ca22a0226ec',
  '712020:ff771fd8-2244-4ce2-9c36-c8b0e0ec325d',
];

export function assigneeOverrides() {
  return accountOverrides({ ...jiraAccountsByEmail, 'dev@timtekno.id': jiraDevAssignees });
}

export function accountOverrides(accounts: typeof jiraAccountsByEmail) {
  const overrides = Object.create(null) as Record<string, string>;
  for (const [email, ids] of Object.entries(accounts)) {
    for (const id of ids) {
      if (Object.hasOwn(overrides, id)) throw new Error(`Duplicate Jira account ID: ${id}`);
      overrides[id] = email;
    }
  }
  return overrides;
}
