# Login Server

A Node.js/Express account and access-management server prototype. The server source defines user, master-user, log, configuration, API-key, and synchronization-queue JSON storage, along with backup handling.

## Technology

- Node.js 20.x (declared in package.json)
- Express
- CORS and body-parser
- bcryptjs and uuid are imported by server.cjs

## Important setup issue

The current package.json does not list all modules imported by server.cjs: bcryptjs and uuid are missing from the declared dependencies. Resolve and pin the dependency versions before attempting to run the server. Do not deploy until the dependency list and startup behavior are verified.

## Data and security

The server stores account records, master-user records, logs, configuration, API keys, and synchronization data in JSON files under data/. It also uses a backups/ directory. These files may contain sensitive information. Keep them out of public repositories, restrict filesystem permissions, encrypt backups, and never expose API keys or user records.

Review authentication, authorization, session handling, API-key rotation, CORS policy, rate limiting, and backup retention before any production use.

## Status

This is an unfinished server prototype. No production deployment or security audit has been completed.


## Current public-repository exposure to review

This repository is public, and the tracked data/ directory includes api_keys.json, users.json, master-users.json, logs.json, and sync-queue.json. Do not assume these files are empty or safe to publish. Review them privately without sharing their contents. If they contain real API keys, account records, logs, or personal data, remove the sensitive material from Git history as appropriate, rotate affected keys, and restrict access to the repository/data. Do not commit live production data.
