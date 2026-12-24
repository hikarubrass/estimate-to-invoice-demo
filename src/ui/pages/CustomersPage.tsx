import { useState } from 'react';
import { searchCustomers } from '../../domain/customers';
import { useApp } from '../context';
import { TextField } from '../parts/Field';
import { Icon } from '../parts/Icon';
import { PageHead } from '../parts/Page';
import { Slip } from '../parts/Slip';

export function CustomersPage() {
  const { snapshot } = useApp();
  const [query, setQuery] = useState('');
  const customers = searchCustomers(snapshot.data, query);
  return (
    <>
      <PageHead
        title="取引先"
        action={
          <a className="btn main" href="#/customers/new">
            <Icon name="plus" />
            取引先を登録
          </a>
        }
      />
      <div className="search" role="search">
        <TextField
          field="query"
          type="search"
          label="名前・担当者で検索"
          message={undefined}
          value={query}
          onChange={setQuery}
        />
      </div>
      <Slip title="取引先の一覧" count={customers.length}>
        {customers.length === 0 ? (
          <div className="none" role="status">
            「{query.trim()}」に合う取引先はありません
            <button type="button" className="btn" onClick={() => setQuery('')}>
              検索を消す
            </button>
          </div>
        ) : (
          <ul>
            {customers.map(({ id, name, contact }) => (
              <li className="row" key={id}>
                <a href={`#/customers/${id}`}>
                  <span className="t">{name}</span>
                  {contact && <span className="c">{contact}</span>}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Slip>
    </>
  );
}
