# Security

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private
vulnerability reporting: **Security → Report a vulnerability** on this repository
(https://github.com/VadimKryuchkov/facilis-editor/security/advisories/new).
Include the steps to reproduce and the version of the app
(Settings → Apps → Facilis Editor).

You can also mail **vadim@levia.team**. You can expect a first reply within a few days.

## Scope

Facilis Editor is a Home Assistant app that runs behind ingress and only accepts
connections from the Supervisor. Anything that lets a user read or write files
outside the configuration folder, escape the AppArmor profile, or reach the
Supervisor token from the browser is in scope.
