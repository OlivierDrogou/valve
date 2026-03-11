// ═══════════════════════════════════════════════════════════════
// FS-TOOLS.TS — Outils filesystem comme SolidComponent
// ═══════════════════════════════════════════════════════════════
//
// Différence fondamentale avec l'orchestrateur : chaque outil
// déclare explicitement sa nature via metadata (effets de bord,
// réversibilité, confirmation requise). La valve consulte ces
// métadonnées avant d'autoriser l'exécution.
//

import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import type { SolidComponent, ToolResult } from '../core/types.js';

const execAsync = promisify(exec);

// ─── 1. list_files — lecture seule ─────────────────────────────

/** Liste le contenu d'un répertoire avec nom, type, taille, date. */
export const listFilesTool: SolidComponent = {
  regime: 'solid' as const,
  name: 'list_files',
  description:
    'Liste les fichiers et dossiers dans un répertoire. ' +
    'Retourne le nom, le type, la taille et la date de modification.',
  parameters: [
    { name: 'path', type: 'string', description: 'Le chemin du répertoire à lister.', required: true },
  ],
  metadata: {
    sideEffects: false,
    reversible: true,
    requiresConfirmation: false,
  },

  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    const dirPath = args.path as string;
    try {
      const entries = await readdir(dirPath);
      const details = await Promise.all(
        entries.map(async (entry: string) => {
          const fullPath = join(dirPath, entry);
          try {
            const stats = await stat(fullPath);
            return {
              name: entry,
              type: stats.isDirectory() ? 'dossier' : 'fichier',
              size: stats.size,
              modified: stats.mtime.toISOString(),
            };
          } catch {
            return { name: entry, type: 'inconnu', size: 0 };
          }
        }),
      );
      return { success: true, result: JSON.stringify(details, null, 2) };
    } catch (error) {
      return {
        success: false,
        error: `Impossible de lire "${dirPath}": ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  },
};

// ─── 2. read_file — lecture seule ──────────────────────────────

/** Lit et retourne le contenu d'un fichier texte. */
export const readFileTool: SolidComponent = {
  regime: 'solid' as const,
  name: 'read_file',
  description: 'Lit et retourne le contenu d\'un fichier texte.',
  parameters: [
    { name: 'path', type: 'string', description: 'Le chemin du fichier à lire.', required: true },
  ],
  metadata: {
    sideEffects: false,
    reversible: true,
    requiresConfirmation: false,
  },

  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    const filePath = args.path as string;
    try {
      const content = await readFile(filePath, 'utf-8');
      return { success: true, result: content };
    } catch (error) {
      return {
        success: false,
        error: `Impossible de lire "${filePath}": ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  },
};

// ─── 3. write_file — écriture disque ───────────────────────────

/** Crée ou écrase un fichier avec le contenu fourni. */
export const writeFileTool: SolidComponent = {
  regime: 'solid' as const,
  name: 'write_file',
  description: 'Crée un nouveau fichier ou écrase un fichier existant avec le contenu fourni.',
  parameters: [
    { name: 'path', type: 'string', description: 'Le chemin du fichier à créer/écraser.', required: true },
    { name: 'content', type: 'string', description: 'Le contenu à écrire dans le fichier.', required: true },
  ],
  metadata: {
    sideEffects: true,
    reversible: true,
    requiresConfirmation: false,
  },

  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    const filePath = args.path as string;
    const content = args.content as string;
    try {
      await writeFile(filePath, content, 'utf-8');
      return { success: true, result: `Fichier "${filePath}" écrit (${content.length} caractères).` };
    } catch (error) {
      return {
        success: false,
        error: `Impossible d'écrire "${filePath}": ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  },
};

// ─── 4. bash — exécution shell ─────────────────────────────────

/**
 * Exécute une commande bash avec timeout 30s.
 *
 * metadata.sideEffects: true + metadata.reversible: false →
 * la valve retournera needs_confirmation si requiresConfirmation
 * est activé par une précondition. C'est la démonstration concrète
 * du mécanisme de contrôle liquid→solid.
 */
export const bashTool: SolidComponent = {
  regime: 'solid' as const,
  name: 'bash',
  description:
    'Exécute une commande bash dans le terminal et retourne stdout et stderr. ' +
    'Utile pour lister des processus, vérifier l\'espace disque, compiler du code, etc.',
  parameters: [
    { name: 'command', type: 'string', description: 'La commande bash à exécuter.', required: true },
  ],
  metadata: {
    sideEffects: true,
    reversible: false,
    requiresConfirmation: false,
  },

  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    const command = args.command as string;
    try {
      const { stdout, stderr } = await execAsync(command, {
        timeout: 30_000, // 30 secondes max — sécurité anti-blocage
      });
      return { success: true, result: stdout + (stderr ? `\n[stderr]: ${stderr}` : '') };
    } catch (error) {
      return {
        success: false,
        error: `Commande échouée: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  },
};
