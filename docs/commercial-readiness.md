# Singapore commercial and school release review

Review date: 6 December 2026. Intended operators: Logan and Daozhen, Singapore. Intended minimum age: 13. This is an engineering assessment and release checklist, not legal advice, certification or a guarantee against claims. Stage 3 was skipped at the owners’ request.

**Release status:** technical changes are on `google_stuff`. Stage 2 and this Stage 4 continuation have not been deployed. The live service remains on the earlier Stage 1 revision. Do not advertise the service as school-approved, PDPA-certified or cleared for commercial sale based on this work.

## Changes and problems addressed

| Area | Problem | Fix and limit |
| --- | --- | --- |
| Service consent | A project acknowledgement was not an enforceable choice about transfers | Stage 2 adds separate AI, paper discovery and cloud switches; defaults off; server checks every protected request. In-flight work may still finish. |
| Hidden DOI lookup | Link imports could enrich metadata through Crossref even with discovery off | Enrichment now uses the authenticated account’s saved search permission, never a client-supplied permission. Importing a DOI URL still contacts that URL as explicitly requested. |
| Sessions | A copied signed cookie could otherwise survive sign-out | Durable hashed session ledger, single-device and all-device revocation, maximum ten sessions. Offline copies cannot be remotely erased. |
| Data deletion | Old tabs could restore deleted account projects | Deletion fence, conditional storage writes, new account-data epoch, session revocation and local cache cleanup. Failed deletion stays fenced for retry. Seven-day cloud recovery retention still applies. |
| Younger users | No age/guardian declaration before account creation | Server requires a strict confirmation before verifying Google identity; legacy accounts cannot enable hosted services until they confirm. Stores only declaration version and time. This is self-declaration, not verified parental consent or age assurance. |
| Publisher content | Search redistributed abstracts without checking their licences | Search now returns citation facts and publisher links only. Users still need appropriate rights for imports, AI processing and exports. |
| Remote fonts | Opening pages contacted Google Fonts without a user decision | Removed both remote font imports. Uses the existing local/system font stack. Google identity services still load when sign-in is requested after declaration. |
| Library attribution | No consolidated notices shipped with the app | Added `npm run notices`, public `THIRD_PARTY_NOTICES.txt`, lockfile-linked `dependency-inventory.json`, bundled PDF.js notices and Docker generation for the installed release platform. |
| Missing package notices | Two dependencies lacked standalone licence files | Preserved data-uri-to-buffer’s README licence and recovered @nodable/entities’s MIT notice from its exact npm `gitHead`. Canvas gets the matching upstream MIT notice; bundled native components still need review. |
| Public explanations | Docs claimed there were no accounts or remote database | Corrected privacy/setup copy, added safe-use/source-rights guidance and a privacy-request/copyright/safety contact route. No legally binding terms were silently published. |

## Validation and scope

- Full local suite on Node 26.10.0: 148 passing tests; lint and whitespace checks pass. The production image uses Node 22 and still needs its container/staging checks. Includes legacy consent, rejection before Google verification, revocation, deletion races, cloud permission and DOI enrichment regressions.
- `npm audit --omit=dev`: zero reported vulnerabilities on the review date. This is an advisory snapshot, not penetration testing or proof of security.
- Licence inventory: 89 installed production packages on macOS ARM64, 10 uninstalled platform-specific optional packages recorded. Declared npm licences are MIT, Apache-2.0, BSD-3-Clause, ISC and Unlicense. PDF.js also bundles separate font, character-map, colour-profile and decoder notices; declarations alone do not capture these.
- The Docker build regenerates notices for its Linux packages. That build and a full native/OS component audit were not executed in this review. Native Skia/linked-library attribution remains explicitly flagged. Do not distribute an installer/container to customers until that audit is complete.
- Browser checked with an isolated dummy account: older-account declaration is visible, enabling a service without it is rejected, and the safe-use guide fits a 390px viewport. No real account data was deleted or sent to providers.

## Gates before a paid or school release

| Gate | Next action / owner | Evidence needed |
| --- | --- | --- |
| Legal operator and registration | Logan and Daozhen: choose the operating arrangement with a Singapore adviser; confirm eligibility before selling under Lattice | Legal names/entity, registration decision, authorised adult signatory if necessary, business contact. ACRA says registration is generally needed for regular profit-making activity unless exempt, and registrants must be 18+. [ACRA requirements](https://www.acra.gov.sg/register/business/requirements-eligibility/) |
| Ownership and branding | Both founders and every contributor, including friends: document rights to code, designs, assets and school-created work; check the name | Contributor assignments/licences, school IP permission where relevant, trademark/name search. `UNLICENSED` in package.json does not prove ownership or grant a customer licence. |
| Customer agreement | Singapore lawyer reviews [terms draft](terms-draft.md) after operator details are settled | Final terms, permitted use, support, termination/export, liability and consumer-rights review; versioned acceptance when actually published. Pricing, tax, billing, refunds and renewal rules before any payment flow. |
| PDPA accountability | Operators appoint a DPO and implement the request/incident process | Named DPO, monitored public contact, request log, identity-check procedure, correction/access and withdrawal handling, incident escalation and current notification assessment procedure. [PDPC obligations](https://www.pdpc.gov.sg/overview-of-pdpa/the-legislation/personal-data-protection-act/data-protection-obligations) |
| Data processing and transfers | Operators review OpenAI/Google agreements and school contracts | Applicable processor terms/DPA, subprocessors and transfer assessment. Singapore bucket location does not mean every provider processes only in Singapore. [PDPC processing clauses guide](https://www.pdpc.gov.sg/-/media/files/pdpc/pdf-files/resource-for-organisation/guide-on-data-protection-clauses-for-agreements-relating-to-the-processing-of-personal-data-1-feb-2021.pdf) |
| Teen safety | Product owners with a safeguarding adviser/teacher: evaluate ages 13–17 before broad rollout | Age-appropriate input/output filters, safety evaluations, abuse/report escalation, and an appropriate age/parental-consent procedure. A checkbox is insufficient evidence of a complete child-safety programme. Review the configured model against current provider guidance. [OpenAI under-18 guidance](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance) |
| School use | School and operators agree responsibilities before enrolling classes | Written permission/contract, data-controller/processor roles, permitted student content, parent information/consent arrangements, retention, security review and offboarding. Do not assume a teacher’s enthusiasm is procurement or legal approval. |
| Copyright | Operators set a review/takedown process and source rules | Rights-holder contact workflow; confirm publisher/subscription terms for uploads, AI and exports. User permission to read is not blanket redistribution permission. [Crossref metadata licensing](https://www.crossref.org/documentation/retrieve-metadata/rest-api/rest-api-metadata-license-information/) |
| Operations | Maintainers deploy to staging, then verify production and rollback | Exact release image, appropriate IAM/MFA, secrets, budget alerts, monitoring, restoration test, documented storage/log retention and security review. No change to collaborators’ project ownership was made in this task. |

PDPC pages were partly blocked by the publisher’s browser verification during this review. The links are official review resources; counsel/DPO must check their current full guidance before adopting procedures. This report deliberately does not infer that Singapore’s rules permit every 13-year-old to consent to every processing activity or contract.

## Operating procedures to adopt

1. **Privacy requests:** monitor the published inbox; record receipt and scope; verify account ownership with minimum information; supply/correct data securely or explain applicable restrictions; record the outcome. Do not ask users to email identity documents or entire research projects by default. An actual response-time policy and responsible person must be assigned.
2. **Incidents:** contain access, preserve minimal relevant evidence, rotate compromised secrets, involve the designated DPO, assess impact and notification duties promptly using current PDPC guidance, then document remediation. Do not delete evidence or make unsupported promises to users. This is a proposed process; no on-call service is configured.
3. **Safety/copyright reports:** acknowledge privately, avoid requesting harmful or sensitive attachments, investigate the referenced output/source, restrict or remove problematic material where authorised, and document the decision. School incidents need an agreed safeguarding contact.
4. **Releases:** run tests, lint, security advisory scan and notice generation; review dependency changes and native components; verify configured retention and provider terms; stage and test before promoting. Preserve the previous working revision for rollback.
5. **Retention:** set a justified period for inactive research, account control records, usage logs and hosting logs. The app currently retains projects until deletion, keeps minimal deletion/revocation controls, and relies on seven-day cloud soft deletion. No automatic inactivity purge or final log-retention policy is implemented.

The engineering fixes remove specific obstacles to release. Remaining legal and operational gates require decisions, evidence and sometimes contracts; they cannot be resolved by promising that the app has “no legal issues.”
