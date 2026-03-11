# VALVE.md — Cartographie Solid/Liquid

Document vivant. Mis a jour avec le code.

## Liquid (recommande, n'execute jamais)

- Client LLM — llm-client.ts
- Boucle ReAct — agent.ts

## Solid (execute, effets de bord reels)

- Registre d'outils — tool-registry.ts
- Outils specialises — specializations/*/tools.ts
- Memoire — memory-provider.ts

## Valve (frontiere)

- valve.ts — unique pont entre liquid et solid
- valve-rules.ts — convertit config en preconditions

## Invariants proteges

- I1 : Aucun outil inconnu n'est execute
- I2 : Aucun outil a effets de bord sans valve (fail-closed)
- I3 : Toute execution retourne un ToolResult structure
