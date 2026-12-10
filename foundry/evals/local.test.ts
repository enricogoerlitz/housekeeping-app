import { describe, expect, it } from 'vitest';

import { assertLocal, callsOfItems } from './local';

describe('eval runner, local only (spec 0112)', () => {
  it('AC-008: refuses any address that is not on this machine', () => {
    expect(assertLocal('http://127.0.0.1:54321/')).toBe('http://127.0.0.1:54321');
    expect(assertLocal('http://localhost:54399/functions/v1')).toBe(
      'http://localhost:54399/functions/v1',
    );
    for (const url of [
      'https://abcdefgh.supabase.co',
      'http://127.0.0.1.example.com',
      'http://10.0.0.5:54321',
    ])
      expect(() => assertLocal(url)).toThrow(/lokalen Stack/);
  });

  it('AC-009: pairs each tool call with its output, arguments and output parsed', () => {
    expect(
      callsOfItems([
        { id: 'i1', type: 'message' },
        {
          id: 'i2',
          type: 'function_call',
          name: 'list_chores',
          call_id: 'c1',
          arguments: '{"query":"Filter"}',
        },
        {
          id: 'i3',
          type: 'function_call',
          name: 'propose_actions',
          call_id: 'c2',
          arguments: 'nope',
        },
        { id: 'i4', type: 'function_call_output', call_id: 'c1', output: '{"total":0}' },
      ]),
    ).toEqual([
      { name: 'list_chores', args: { query: 'Filter' }, output: { total: 0 } },
      { name: 'propose_actions', args: 'nope', output: undefined },
    ]);
  });
});
