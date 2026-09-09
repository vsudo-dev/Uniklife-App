# Uniklife Admin RBAC (V3)

## Enterprise hierarchy

```
Platform
  → Department
    → Team
      → Role
        → Permission Group
          → Individual User (optional overrides)
```

Prefer **role + permission groups**. Use individual overrides sparingly.

## Golden rules

1. Never hardcode permissions.
2. Every permission is configurable.
3. Every action is audit logged.
4. Super Admin is the only unrestricted operational role (with Platform Owner).
5. Platform Owner has ultimate control.
6. Least privilege — staff only get what they need.
7. Every permission change is audited.
8. Custom roles expand the platform without code deploys.

## Database (logical → physical)

| Spec | Table |
|------|--------|
| admin_users / staff | `platform_staff` |
| roles | `platform_roles` |
| permissions | `platform_permissions` |
| role_permissions | `platform_role_permissions` |
| user_roles | `platform_staff.role_id` |
| departments | `platform_departments` |
| staff_activity / metrics | `platform_staff_metrics` |
| staff_sessions | `platform_staff_sessions` |
| staff_audit_logs | `audit_logs` (enriched) |
| approval_workflows | `platform_approval_workflows` + steps/requests |
| permission_groups | `platform_permission_groups` + items |

## Performance targets

| Check | Target | Implementation |
|-------|--------|----------------|
| Role validation | &lt;10ms | Indexed `platform_staff(user_id,status)` + role rank |
| Permission check | &lt;5ms | `has_platform_permission` SECURITY DEFINER + indexes |
| Dashboard | &lt;300ms | Parallel client fetches; summary view `platform_role_summary` |

## Packs

- **Finance (§21)** — revenue, refunds, GST, invoices, taxes, settlement (highly restricted)
- **AI (§22)** — use, manage, prompts, analytics, cost, settings, models
- **Support (§23)** — tickets, chat, email, calls, KB, macros, escalations
- **Read only (§24)** — view only; no export/edit/delete

## Future

ABAC · temporary roles · time-based · location-based · AI permission suggestions · workflow automation.
