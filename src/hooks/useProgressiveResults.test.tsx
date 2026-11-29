import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useProgressiveResults } from './useProgressiveResults';

describe('lotes locais de resultados clínicos', () => {
  it('expande em 15, mantém o lote durante seleção e reinicia na busca ou resposta nova', () => {
    const source = {procedimentos: Array.from({length: 30}), cids: Array.from({length: 30})};
    const {result, rerender} = renderHook(({rows, query}) => useProgressiveResults(rows, query), {initialProps: {rows: source, query: 'consulta'}});
    expect(result.current.limit).toBe(15);
    act(() => result.current.showMore());
    expect(result.current.limit).toBe(30);
    rerender({rows: source, query: 'consulta'});
    expect(result.current.limit).toBe(30);
    rerender({rows: source, query: 'outro'});
    expect(result.current.limit).toBe(15);
    act(() => result.current.showMore());
    rerender({rows: {...source}, query: 'outro'});
    expect(result.current.limit).toBe(15);
  });
});
