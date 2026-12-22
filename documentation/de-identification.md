---
title: "De-identification"
tags: ["de-identification"]
category: "Privacy & Security"
isPublished: true
---

# De-identification

## Overview

**You are responsible for de-identifying your data before you put it into Sandpiper.** Sandpiper does not find, mask or remove names or other personal information, at upload or at any later step.

**De-identification** means removing or replacing details that could identify a person, such as names, schools, addresses, phone numbers and email addresses. The NTO develops de-identification tools as a separate project. They are not part of Sandpiper, and your uploads do not pass through them.

## What happens to the data you upload

1.  **Files:** Sandpiper splits your **File** by `session_id` and stores every column or field you included, even the ones it does not use.
2.  **LLM call at upload:** Sandpiper sends the speaker labels from the first session to an LLM, to work out who leads the conversation.
3.  **Sessions:** Each **Session** keeps the speaker labels, the text and any timestamps exactly as you wrote them. Sandpiper uses the `session_id` to name the session.
4.  **LLM calls in a Run:** The LLM receives the speaker labels, the full text and any timestamps for each session you select. Verification and **Adjudication** can send them again.
5.  **Human annotations:** Sandpiper stores the CSV you upload. The annotator names in its column headings become run names and appear in exports.
6.  **Prompts and Codebooks:** What you write in a **Prompt** is sent to the LLM in every run that uses it, and when Sandpiper checks the prompt or suggests changes to it. **Codebook** examples are sent when you create a prompt from the codebook, and they can become part of that prompt.
7.  **Working copies and logs:** Sandpiper makes working copies of your files on its servers when it processes, displays or exports them. Its server logs can also hold parts of your data: a `session_id` if an upload fails, and annotations if runs disagree during adjudication. Annotations can quote the transcript.
8.  **Access:** Everyone on the project's **Team** can read its sessions, and so can Sandpiper administrators. An administrator can also publish a prompt for every Sandpiper user to read.
9.  **Exports:** Exports are not de-identified. They include your prompt, and most include the transcript text. Annotations can quote it too.

In the hosted application, LLM calls go through Cornell University's **AI Gateway**. Sandpiper does not remove identifying details before it sends a call to the gateway.

## Before you upload

1.  **Check your permissions:** Confirm that your IRB approval and data agreements allow you to upload this data and to send it to an LLM. Sandpiper does not check whether your data meets **FERPA**, **COPPA** or IRB requirements.
2.  **Remove extra columns:** Keep only `session_id`, `role` (or `speaker`), `content` and `sequence_id`, plus `start_time`, `end_time` or `timestamp` if you need them.
3.  **Use codes, not names:** Label speakers `Tutor` or `Student_A`. Label human annotators `coder_1`, not by name. Use a study code for `session_id`, not a name, an email address or a school ID number.
4.  **Clean the text:** In `content`, replace names, schools, places, contact details, usernames and birth dates with placeholders such as `[STUDENT_NAME]`. Look for people mentioned in passing, such as siblings, friends and teachers. Do the same with any example you copy into a prompt or codebook.
5.  **Keep the math:** Automated tools can mistake the numbers in a math problem for personal details. Check that the numbers you need are still there.
6.  **Read a sample yourself:** Automated tools miss some names. Read some transcripts from each source before you upload.
7.  **Keep the key somewhere else:** If you have a list that links study codes to people, do not upload it.

## If you find a name after you upload

You cannot edit or delete a single file or session. Delete the **Project**, or ask its creator or a team admin to delete it. Then correct your file and upload it to a new project.

Deleting a project does not undo LLM calls that were already made, and it does not clear working copies or server logs. Exports that people downloaded keep the name too.

Check your prompts and codebooks as well. The editor locks each version when you save it, and deleting a prompt or codebook hides it but does not erase it. For help with a name you cannot remove, contact sandpipersupport@cornell.edu.

## Related Concepts

- **[Files](files)** — The raw data you upload
- **[Sessions](sessions)** — The data an LLM reads in a run
- **[Transcripts](transcripts)** — The fields Sandpiper needs
- **[Privacy Policy](privacyPolicy)** — Full terms of use and data handling
