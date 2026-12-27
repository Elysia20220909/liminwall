package db

import "database/sql"

// lockCompanyScopeShared acquires the company-scope advisory lock in shared
// mode so concurrent asset upserts and task creation run in parallel while
// still blocking during exclusive CompanyStore scope mutations/reattribution.
func lockCompanyScopeShared(tx *sql.Tx) error {
	_, err := tx.Exec(`SELECT pg_advisory_xact_lock_shared($1)`, companyScopeMutationLock)
	return err
}

// hydrateCompanyScopes populates Scope for every company in one batched query.
func (s *CompanyStore) hydrateCompanyScopes(companies []*CompanyWithScope) error {
	if len(companies) == 0 {
		return nil
	}
	ids := make([]int64, len(companies))
	byID := make(map[int64]*CompanyWithScope, len(companies))
	for i, cws := range companies {
		cws.Scope = make([]ScopeRule, 0)
		ids[i] = cws.ID
		byID[cws.ID] = cws
	}
	rows, err := s.db.Query(`
SELECT id, company_id, kind,
       COALESCE(domain,''), COALESCE(net::text,''), COALESCE(value,''), raw, COALESCE(reason,'')
FROM company_scope
WHERE company_id = ANY($1::bigint[])
ORDER BY company_id, id`, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var r ScopeRule
		if err := rows.Scan(&r.ID, &r.CompanyID, &r.Kind, &r.Domain, &r.Net, &r.Value, &r.Raw, &r.Reason); err != nil {
			return err
		}
		if cws := byID[r.CompanyID]; cws != nil {
			cws.Scope = append(cws.Scope, r)
		}
	}
	return rows.Err()
}
