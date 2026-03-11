// ═══════════════════════════════════════════════════════════════
// MAIN.TS — Point d'entrée one-shot (assembleur)
// ═══════════════════════════════════════════════════════════════
//
// Assemblage des composants dans l'ordre :
//   1. Registre (solid) — liste close des outils
//   2. Valve (déterministe) — gardien liquid→solid
//   3. Agent (liquid) — boucle ReAct pilotée par le LLM
//
// C'est le SEUL fichier qui instancie des classes concrètes.
// Même pattern que l'orchestrateur (main.ts = assembleur unique).
//

import { ToolRegistryImpl } from './core/tool-registry.js';
import { ValveImpl } from './core/valve.js';
import { Agent } from './core/agent.js';
import {
  listFilesTool,
  readFileTool,
  writeFileTool,
  bashTool,
} from './tools/fs-tools.js';

// ─── 1. Registre — liste close des outils solid ───────────────

const registry = new ToolRegistryImpl();
registry.register(listFilesTool);
registry.register(readFileTool);
registry.register(writeFileTool);

// bashTool enregistré mais déclenchera needs_confirmation via
// la valve (sideEffects: true + reversible: false) — traité
// comme rejected en CLI jusqu'au Palier 6 HITL
registry.register(bashTool);

// ─── 2. Valve — injectée, pas créée dans l'agent ──────────────

const valve = new ValveImpl(
  {
    specialization: 'filesystem',
    preconditions: [],           // pas de préconditions métier pour l'instant
    defaultBehavior: {
      onRejection: 'retry',
      maxRetries: 2,
    },
    // valveBypass non défini → fail-closed par défaut
  },
  registry,
);

// ─── 3. Agent — reçoit valve et registry par injection ─────────

const agent = new Agent({
  apiKey: process.env.ANTHROPIC_API_KEY ?? '',
  systemPrompt:
    'Tu es un agent assistant avec accès au système de fichiers.\n' +
    'Tu utilises les outils disponibles pour répondre aux demandes.\n' +
    'Pour toute action irréversible, la valve demandera confirmation.',
  valve,
  registry,
  maxIterations: 10,
});

// ─── 4. Requête de démonstration ───────────────────────────────

const result = await agent.run('Liste les fichiers du dossier courant.');
console.log('\n── Réponse finale ──');
console.log(result);
