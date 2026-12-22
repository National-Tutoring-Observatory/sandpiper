---
title: "Privacy Policy"
tags: ["privacy", "terms-of-use", "compliance"]
category: "Privacy & Security"
isPublished: true
---

# Privacy Policy

## Overview

Sandpiper is hosted by **Cornell University** and developed by the **National Tutoring Observatory (NTO)**. This document summarizes the key privacy and data handling practices that govern your use of the application. The full **Terms of Use and Privacy Policy** is presented to all users during the registration process.

## Data Handling

### Your Responsibility for De-identification

You are responsible for de-identifying your data before you upload it. Sandpiper does not find, mask, or remove names or other personal information from the data you upload.

### Storage and Encryption

Your uploaded data is encrypted at rest and in transit using industry-standard **AES-256 encryption**. The application and all data are hosted securely on **Amazon Web Services (AWS)** infrastructure in the United States.

### Cornell Secure AI Gateway

All Large Language Model (LLM) API calls are routed through Cornell University's **AI Gateway**, a secure, university-managed proxy operated by the AI Innovation Hub. The gateway ensures that your prompts, responses, and data are never stored or used by the underlying model providers (e.g., OpenAI, Google, Anthropic). No data passes directly to third-party AI services outside of this controlled environment.

### Prohibited Uses of Data

Sandpiper will never use your uploaded data to train, fine-tune, evaluate, or improve foundation models, speech models, tutoring models, biometric systems, or other general-purpose AI systems. We do not sell your personal information, share data for advertising purposes, or access your data for internal NTO analyses without explicit consent.

## User Rights

### Data Access and Portability

You have the right to request access to the personal data Sandpiper holds about you and receive it in a structured format.

### Data Deletion

You may delete your data at any time from your project settings. Upon deletion, all associated files and annotations are permanently removed from active AWS servers within 30 days. You may also request the complete deletion of your user account.

### Withdrawing Consent

You can withdraw consent for processing at any time by ceasing use of the application and contacting NTO administrators to purge your account data.

## Compliance

Sandpiper is designed with **FERPA-** and **COPPA-eligible** workflows in mind for researchers working with educational data. Sandpiper strictly operates as a data processor for uploaded tutoring transcripts, and all processing is handled within Cornell's secure infrastructure, aligned with institutional data classification standards.

## How to use

1.  **Review Terms:** The full Terms of Use and Privacy Policy is presented during account registration. You must agree before using the application.
2.  **Manage Your Data:** Use the project settings to delete your uploaded data at any time.
3.  **Contact Us:** For questions about privacy or data practices, contact the National Tutoring Observatory at sandpipersupport@cornell.edu.

## Related Concepts

- **[De-identification](de-identification)** — What to remove from your data before you upload it
- **[Authentication](authentication)** — How your account data is managed
- **[Teams](teams)** — How team-level data access works
- **[LLM Providers](llmProviders)** — How the AI Gateway secures LLM calls
