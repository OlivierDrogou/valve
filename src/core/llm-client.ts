// ═══════════════════════════════════════════════════════════════
// LLM-CLIENT.TS — Client HTTP brut vers l'API Claude
// ═══════════════════════════════════════════════════════════════
//
// Composant liquid : probabiliste, non déterministe.
// Ce module fait UNE seule chose : envoyer des messages à
// l'API Claude et recevoir les réponses.
//
// Pas de SDK — fetch() direct. Choix pédagogique :
// on voit ce qui se passe sur le fil.
//

import type { LiquidComponent } from './types.js';

// ─── Types locaux — format API Claude ──────────────────────────

/** Format attendu par l'API Claude pour décrire un outil. */
export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, unknown>;
    required: string[];
  };
}

/** Un message dans la conversation. */
export interface Message {
  role: 'user' | 'assistant';
  content: string | ContentBlock[];
}

/** Bloc de contenu retourné par l'API. */
export interface ContentBlock {
  type: 'text' | 'tool_use' | 'tool_result';
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: string;
}

/** Réponse complète de l'API Claude. */
export interface LLMResponse {
  content: ContentBlock[];
  stop_reason: 'end_turn' | 'tool_use' | 'max_tokens';
}

// ─── Client ────────────────────────────────────────────────────

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';

/**
 * Client HTTP brut vers l'API Claude.
 *
 * Marqué LiquidComponent — composant probabiliste.
 * Pas de SDK, pas de magie : fetch(), headers, JSON.
 */
export class LLMClient implements LiquidComponent {
  readonly regime = 'liquid' as const;

  constructor(private readonly apiKey: string) {}

  /**
   * Envoie des messages à Claude et récupère sa réponse.
   *
   * @param messages    - Historique de la conversation
   * @param systemPrompt - Instructions permanentes
   * @param tools       - Outils disponibles pour le LLM
   */
  async chat(
    messages: Message[],
    systemPrompt: string,
    tools?: ToolDefinition[],
  ): Promise<LLMResponse> {
    // Préparation du payload
    const payload: Record<string, unknown> = {
      model: 'claude-sonnet-4-20250514',
      max_tokens: 4096,
      system: systemPrompt,
      messages,
    };

    // Outils seulement s'il y en a
    if (tools && tools.length > 0) {
      payload.tools = tools;
    }

    // Appel HTTP brut
    const response = await fetch(ANTHROPIC_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(payload),
    });

    // Erreur HTTP → throw avec le body
    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`API Claude erreur ${response.status}: ${errorBody}`);
    }

    // Extraction de la réponse
    const data = (await response.json()) as {
      content: ContentBlock[];
      stop_reason: string;
    };

    return {
      content: data.content,
      stop_reason: data.stop_reason as LLMResponse['stop_reason'],
    };
  }
}
