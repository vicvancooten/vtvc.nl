# Triage labels

Every build ticket carries exactly one of these labels.

| Label | Meaning |
|---|---|
| `ready-for-agent` | Sharp enough for an agent to build alone (AFK) |
| `ready-for-human` | Only Vic can do this (HITL). Its title starts with "Vic:", and an agent never does it or closes it |

A ticket can be picked up when every ticket that blocks it is closed.
