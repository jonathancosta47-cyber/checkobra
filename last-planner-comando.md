---
description: Finaliza o módulo Last Planner (branch, banco, tipos, testes, conferência e commit)
---

Os arquivos do módulo **Last Planner** já foram escritos neste projeto. Sua tarefa é integrar, conferir e deixar pronto para commit. Responda sempre em português.

Arquivos novos:
- `supabase/migrations/20261128000100_last_planner.sql` (tabelas `lp_tarefas`, `lp_avancos`, `lp_restricoes` com RLS)
- `src/lib/last-planner.ts` (regras: status, previsto x executado, PPC, causas, restrições, curva S)
- `src/lib/last-planner-store.ts` (acesso ao Supabase)
- `src/components/PainelLastPlanner.tsx`, `src/components/FormTarefa.tsx`
- `src/routes/planejamento.index.tsx`, `src/routes/planejamento.nova.tsx`, `src/routes/planejamento.$id.tsx`
- `src/test/last-planner.test.ts`

Arquivos alterados: `src/components/AppShell.tsx`, `src/lib/modules.ts`, `src/routes/empreendimentos.$id.index.tsx`, `src/integrations/supabase/types.ts`, `src/routeTree.gen.ts`, `src/test/app-shell.test.ts`.

Siga estes passos, na ordem:

1. **Git.** Rode `git status` e `git branch --show-current`. Se houver alterações de outra tarefa misturadas que não sejam as listadas acima, pare e me mostre antes de continuar. Crie a branch `last-planner` a partir da atual (`git checkout -b last-planner`); as alterações não commitadas vêm junto.

2. **Conferência de código.** Rode `npx tsc --noEmit` e `npm run lint`. Corrija os erros nos arquivos do Last Planner. Não mexa em erros que já existiam em outros arquivos; só me avise deles.

3. **Testes.** Rode `npm test`. Todos os testes devem passar. Se algum teste antigo quebrar por causa das alterações (por exemplo o título do cabeçalho ou o botão +), corrija o código, não o teste, a menos que o teste esteja claramente desatualizado; nesse caso explique.

4. **Banco.** Antes de aplicar, me mostre um resumo da migration e **peça minha confirmação**, porque `db push` altera o banco remoto. Depois que eu confirmar:
   - `npm run db:push`
   - `npm run db:types` (regenera `src/integrations/supabase/types.ts`; confira com `git diff` que as tabelas `lp_*` continuam lá e que nada mais sumiu)
   - rode de novo `npx tsc --noEmit` e `npm test`.
   Se o push falhar (por exemplo, função `tem_papel`, `pode_ver_empreendimento` ou `tocar_updated_at` com outra assinatura), leia as migrations anteriores, ajuste a migration nova e tente de novo.

5. **Conferência na tela.** Rode `npm run dev` (se já não estiver rodando) e confira:
   - a página do empreendimento mostra o card "Last Planner";
   - `/planejamento` abre com as abas Painel, Tarefas e Restrições;
   - o botão + em `/planejamento` leva a `/planejamento/nova`;
   - criar uma tarefa, registrar avanço, adicionar e resolver uma restrição funcionam e aparecem no painel;
   - a tela fica boa na largura de celular (390 px).
   Se não conseguir abrir o navegador, me diga o que conferir.

6. **Commit.** Quando tudo passar, faça um commit em português, por exemplo:
   `Last Planner: tarefas, avanço diário, PPC, restrições, curva S e painel por empreendimento`.
   Não faça push sem eu pedir.

7. **Resumo final.** Me diga em poucas linhas o que foi feito, o que foi corrigido e se ficou alguma pendência.
