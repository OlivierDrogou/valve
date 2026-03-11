// ═══════════════════════════════════════════════════════════════
// AGENT.TS — Boucle ReAct avec valve liquid→solid
// ═══════════════════════════════════════════════════════════════
//
// Cœur du système Valve. Pattern ReAct (Yao et al., 2022) :
//
//   BOUCLE {
//     1. RAISONNE  → Le LLM analyse la situation
//     2. VALVE     → La recommandation est évaluée (liquid→solid)
//     3. AGIT      → Exécution si autorisé
//     4. OBSERVE   → Le résultat revient au LLM
//   } JUSQU'À réponse finale ou limite atteinte
//
// Différence fondamentale avec l'orchestrateur : chaque appel
// outil passe par valve.evaluate() avant exécution. Aucun
// chemin liquid→solid ne contourne la valve.
//

import type {
  LiquidComponent,
  LiquidOutput,
  MemoryProvider,
  SolidComponent,
  ToolRegistry,
  ValveContract,
  ValveDecision,
} from './types.js';
import {
  LLMClient,
  type ContentBlock,
  type LLMResponse,
  type Message,
  type ToolDefinition,
} from './llm-client.js';

// ─── Configuration de l'agent ──────────────────────────────────

/** Configuration injectée — l'agent ne crée jamais ses dépendances. */
export interface AgentConfig {
  apiKey: string;
  systemPrompt: string;
  /** Injectée — jamais créée en interne. */
  valve: ValveContract;
  /** Injectée — jamais créée en interne. */
  registry: ToolRegistry;
  /** Optionnelle — cold path, persistance entre les sessions. */
  memory?: MemoryProvider;
  /** Défaut : 10. */
  maxIterations?: number;
}

// ─── Agent ─────────────────────────────────────────────────────

/**
 * Agent ReAct marqué LiquidComponent.
 *
 * Liquid car son comportement dépend du LLM (probabiliste).
 * La valve est le gardien déterministe entre les recommandations
 * du LLM et l'exécution des outils.
 */
export class Agent implements LiquidComponent {
  readonly regime = 'liquid' as const;

  private client: LLMClient;
  private valve: ValveContract;
  private registry: ToolRegistry;
  private systemPrompt: string;
  private maxIterations: number;
  private memory?: MemoryProvider;

  constructor(private config: AgentConfig) {
    this.client = new LLMClient(config.apiKey);
    this.valve = config.valve;
    this.registry = config.registry;
    this.systemPrompt = config.systemPrompt;
    this.maxIterations = config.maxIterations ?? 10;
    this.memory = config.memory;
  }

  /**
   * Point d'entrée public.
   * Retourne la réponse finale du LLM après la boucle ReAct.
   */
  async run(userMessage: string): Promise<string> {
    console.log('\n╔══════════════════════════════════════════╗');
    console.log('║         DÉMARRAGE DE L\'AGENT (VALVE)     ║');
    console.log('╚══════════════════════════════════════════╝');
    console.log(`📝 Requête : "${userMessage}"\n`);

    // Construire l'historique initial
    const messages: Message[] = [];

    // Injection mémoire (cold path)
    if (this.memory) {
      const keys = await this.memory.list();
      if (keys.length > 0) {
        const entries: string[] = [];
        for (const key of keys) {
          const value = await this.memory.load(key);
          if (value !== null) entries.push(`${key}: ${JSON.stringify(value)}`);
        }
        if (entries.length > 0) {
          messages.push(
            { role: 'user', content: `[Contexte mémoire]\n${entries.join('\n')}` },
            { role: 'assistant', content: 'Compris, j\'ai pris connaissance du contexte.' },
          );
        }
      }
    }

    messages.push({ role: 'user', content: userMessage });

    // Convertir les SolidComponent en ToolDefinition pour l'API Claude
    const toolDefs = this.buildToolDefinitions();

    // ══════════════════════════════════════════════════════════
    // BOUCLE REACT
    // ══════════════════════════════════════════════════════════
    for (let i = 0; i < this.maxIterations; i++) {
      console.log(`── Itération ${i + 1}/${this.maxIterations} ──`);

      // 1. RAISONNE — le LLM analyse la situation
      const response = await this.client.chat(messages, this.systemPrompt, toolDefs);

      // Extraire le texte (s'il y en a)
      const textBlocks = response.content.filter(
        (b): b is ContentBlock & { type: 'text'; text: string } => b.type === 'text',
      );
      if (textBlocks.length > 0) {
        console.log(`💭 Pensée : ${textBlocks[0].text.slice(0, 150)}...`);
      }

      // CAS 1 : le LLM a terminé
      if (response.stop_reason === 'end_turn') {
        console.log('✅ L\'agent a terminé.\n');
        const finalText = textBlocks.map((b) => b.text).join('\n');

        // Cold path : sauvegarder l'échange
        if (this.memory) {
          await this.memory.save('last_query', userMessage);
          await this.memory.save('last_response', finalText.slice(0, 200));
        }

        return finalText;
      }

      // CAS 2 : le LLM veut un outil
      if (response.stop_reason === 'tool_use') {
        const toolUseBlock = response.content.find(
          (b): b is ContentBlock & { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> } =>
            b.type === 'tool_use',
        );

        if (!toolUseBlock) {
          throw new Error('stop_reason=tool_use mais pas de bloc tool_use');
        }

        console.log(`🔧 Outil demandé : ${toolUseBlock.name}(${JSON.stringify(toolUseBlock.input)})`);

        // 2. VALVE — évaluer la recommandation liquid avant exécution
        const recommendation: LiquidOutput = {
          toolName: toolUseBlock.name,
          args: toolUseBlock.input,
        };

        const decision: ValveDecision = await this.valve.evaluate(recommendation);
        console.log(`🔒 Valve : ${decision.status}`);

        let toolResultContent: string;

        if (decision.status === 'authorized') {
          // 3. AGIT — exécution autorisée
          const tool = this.registry.get(decision.toolName)!;
          const result = await tool.execute(decision.validatedArgs);
          console.log(`📋 Résultat : ${result.success ? '✅' : '❌'} ${(result.success ? result.result : result.error).slice(0, 150)}`);
          toolResultContent = result.success ? result.result : `ERREUR: ${result.error}`;

        } else if (decision.status === 'rejected') {
          // Rejet — informer le LLM pour qu'il reformule
          console.log(`🚫 Rejet : ${decision.reason}`);
          toolResultContent = `VALVE_REJECTED: ${decision.reason}${decision.retryable ? ' (reformulation possible)' : ' (non retryable)'}`;

        } else {
          // needs_confirmation — traité comme rejected en mode CLI (Palier 6 HITL)
          console.log(`⏸️  Confirmation requise : ${decision.confirmationPrompt}`);
          toolResultContent = `VALVE_NEEDS_CONFIRMATION: ${decision.reason}. ${decision.confirmationPrompt}`;
        }

        // 4. OBSERVE — renvoyer au LLM
        messages.push({
          role: 'assistant',
          content: response.content,
        });
        messages.push({
          role: 'user',
          content: [{
            type: 'tool_result',
            tool_use_id: toolUseBlock.id,
            content: toolResultContent,
          }] as any,
        });
      }
    }

    // Sécurité : limite atteinte
    console.log('⚠️  Limite d\'itérations atteinte !');
    return 'Limite d\'itérations atteinte. Je n\'ai pas pu terminer.';
  }

  /**
   * Convertit les SolidComponent du registre en ToolDefinition
   * pour l'API Claude.
   */
  private buildToolDefinitions(): ToolDefinition[] {
    return this.registry.list().map((tool: SolidComponent) => ({
      name: tool.name,
      description: tool.description,
      input_schema: {
        type: 'object' as const,
        properties: Object.fromEntries(
          tool.parameters.map((p) => [p.name, { type: p.type, description: p.description }]),
        ),
        required: tool.parameters.filter((p) => p.required).map((p) => p.name),
      },
    }));
  }
}
