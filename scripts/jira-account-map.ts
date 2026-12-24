export const jiraAccountsByEmail: Record<string, readonly string[]> = {
  'yonathanputra7@gmail.com': ['712020:b2fd7bec-b77a-4a04-addd-6d5ae17aca46'],
  'bagusprima09@gmail.com': ['6420f7b61273131f2ae2eafc'],
  'hudsonkarana86@gmail.com': ['712020:c48c00f7-cd1a-4485-aad5-3fb786fbdc9b'],
  'ficky@timtekno.id': [
    '712020:a1aef6c0-ab59-46d1-9b42-b20835820e2c',
    '557058:88fed3b2-bff4-46da-b9b7-6a1af0e34945',
  ],
  'faridcenreng72@gmail.com': ['712020:12e4e3de-bb2e-4f6e-8aec-04e815971c15'],
  'daniel@timtekno.id': ['712020:cd4c3263-e78d-4e8d-9f86-5e93b14369b0'],
  'firosyanammar14@gmail.com': ['712020:6a9116c6-9e17-43fb-ab17-f555344d32eb'],
  'rezaalinirwansyah@gmail.com': ['712020:a172c65f-77a5-449b-8e47-24d61aeddbad'],
  'achmadnofal95@gmail.com': ['60e56a0fbd7f5d0068a4ae9d'],
};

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
