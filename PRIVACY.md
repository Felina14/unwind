# Unwind privacy policy

Last updated: 5 December 2026

Unwind is a Forge app for Jira and Confluence, built by an independent developer as an entry to Atlassian Codegeist 2026. This page lists the data Unwind reads, where it keeps that data, and the one service outside Atlassian it sends data to.

## What Unwind reads

Unwind reads Jira issues, Jira comments and Confluence pages as the signed-in user, through Atlassian's `asUser()` API. A scan returns only content that user can already open.

## What Unwind stores, and where

Unwind keeps its records in Forge storage, which Atlassian hosts for each installation of the app. The developer runs no servers or databases of their own, so no copy of your data reaches the developer.

Forge storage holds:

- Each change under review: the API name, its other names, the version, the environment and the fields that change.
- Scan results: short text snippets from matching issues and pages, with links back to them.
- Answers from service owners: the answer, its scope (versions, environments, fields), an optional note, and the Atlassian account ID of the person who answered.
- Questions Unwind has sent: the Jira issue key, the team, the due date and the answer status.
- Suggestions to register as a consumer, raised from a Jira comment, with the comment author's Atlassian account ID so only that person can confirm.

Unwind also writes to your Jira site:

- It creates a Jira task for each question it sends, assigned to the team's owner.
- It stores a summary of each answer as an issue property on Unwind's own Jira issues, without account IDs, so the Confluence byline can show it.
- It adds a label to issues where a team registered itself as a consumer.

If an administrator connects Unwind to Teamwork Graph, Unwind publishes one document per API, listing the teams that depend on it, their answers and the scope of each answer. Rovo can then find these documents. The documents contain team names and Jira issue links, and no account IDs.

## Data sent outside Atlassian

To label evidence, Unwind sends scan snippets and the API names under review to Amazon Nova models through Amazon Bedrock in the AWS us-east-1 region. Unwind sends no account IDs or email addresses to AWS, and keeps no copy outside Forge storage. AWS describes how Bedrock handles prompts in its [Bedrock data protection documentation](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html). If Bedrock is unavailable, Unwind labels evidence with rules in its own code and sends nothing.

Unwind contains no analytics, tracking or advertising code.

## Removing data

A Jira administrator can uninstall Unwind at any time. Atlassian then deletes the app's Forge storage under its Forge data retention rules. Question tasks, labels and issue properties remain in Jira as ordinary Jira data, and you can delete them like any other issue data.

## Contact

Open an issue at https://github.com/Felina14/unwind/issues.
