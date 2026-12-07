#!/usr/bin/env node
/**
 * agent-prompt.cjs — CONSTRUCTEUR DU PROMPT de l'agent (fonction pure).
 *
 * Pourquoi un module dédié (et non un template inline dans `implement.cjs`) :
 *
 *   Le prompt est le LEVIER de l'autonomie : c'est lui qui décide si l'agent
 *   appelle réellement son outil d'écriture ou se contente de « narrer » son
 *   intention. Trois défauts réels ont été observés avec le modèle local 9B :
 *
 *   1. ACTION en fin de prompt  → le modèle s'arrêtait après `Read`
 *      (2026-11-09 12:38, mission #1373) ;
 *   2. ACTION noyée au milieu   → idem (2026-11-09 14:27, mission #1376) ;
 *   3. `edit` avec oldString multiligne recopié en LF sur un fichier CRLF
 *      → « Could not find oldString » (2026-11-09 13:04, mission #1375).
 *
 *   Correctifs : action en TÊTE (primauté) + rappel en FIN (récence) +
 *   prescription `read` puis `write` (contenu complet) pour les fichiers
 *   courts — l'outil `write` n'a pas d'`oldString`, donc pas de piège CRLF.
 *
 *   Un template inline rend ces corrections invérifiables : on ne peut pas
 *   tester « le prompt réel » sans lancer un agent réel. Ici, le
 *   constructeur est importable : une sonde appelle EXACTEMENT la même
 *   fonction que le runner.
 *
 * Ce module ne fait AUCUNE I/O et n'a AUCUN effet de bord à l'import.
 */
'use strict';

/**
 * @param {object} ctx
 * @param {string} ctx.persona        persona de rôle (référence de style)
 * @param {string} ctx.scopeFiles     fichiers AUTORISÉS (séparés par ', ')
 * @param {object} ctx.opp            opportunité (titre, preuve, dépôt…)
 * @param {object} ctx.mission        mission intégrale (texte, critères…)
 * @param {string} ctx.wt             chemin du worktree
 * @param {string} ctx.wtRel          worktree relatif à la racine
 * @param {string} ctx.engine         moteur RÉELLEMENT exécuté
 * @param {string} [ctx.routedModel]
 * @param {string} [ctx.routedProfile]
 * @param {string} [ctx.declaredAgent] agent déclaré par le profil Factory
 * @param {string} [ctx.failureContext] motif de l'échec précédent
 * @returns {string} prompt complet
 */
function buildAgentPrompt(ctx = {}) {
  const {
    persona = '',
    scopeFiles = '',
    opp = {},
    mission = {},
    wt = '',
    wtRel = '',
    engine = 'opencode',
    routedModel = '',
    routedProfile = 'n/a',
    declaredAgent = null,
    failureContext = '',
  } = ctx;

  const target = scopeFiles || '(le fichier indiqué dans la mission)';

  // ── BLOC 1 — ACTION IMMÉDIATE (primauté) ────────────────────────────────
  const actionBlock = [
    '# ACTION IMMÉDIATE — EXÉCUTION COMPLÈTE, PAS UN SIMPLE RAPPORT',
    'Tu dois appeler tes outils maintenant. Ne commence pas par raconter ce que tu vas faire.',
    '',
    '1. Lis TOUS les fichiers autorisés de la mission, pas seulement le premier.',
    '2. Lis les instructions et les tests pertinents ; vérifie le défaut dans le code réel.',
    '3. Définis un plan court couvrant TOUS les critères d’acceptation.',
    '4. Implémente la correction complète sur TOUS les fichiers nécessaires qui figurent dans le périmètre autorisé.',
    '5. NE T’ARRÊTE PAS après le premier appel write/edit : poursuis les autres fichiers, les tests, la revue du diff et les corrections.',
    '6. Exécute les tests ciblés de la mission, puis les contrôles supplémentaires pertinents dans le temps disponible.',
    '7. Relis le diff final, vérifie les critères d’acceptation, les secrets, le scope et le rollback.',
    '8. Termine seulement quand le travail est complet ou qu’un blocage technique/sécurité précis empêche réellement la suite.',
    '',
    'OUTILS FICHIERS : read avant edit/write ; pour un fichier court, write avec le contenu complet relu ; pour un fichier long, edit avec une ancre courte exacte (fichiers CRLF : éviter les oldString multilignes).',
    'Les outils shell servent à inspecter, lancer tests/builds et contrôles ; ne les utilise jamais pour écrire ou remplacer des fichiers.',
    'Si une action échoue, diagnostique et réessaie avec une méthode adaptée ; ne rends pas la main sur une erreur triviale ou une première tentative.',
  ].join('\n');

  // ── RAPPEL FINAL ─────────────────────────────────────────────────────────
  const finalReminder = [
    '# RAPPEL FINAL — NE PAS ABANDONNER APRÈS LA PREMIÈRE ÉCRITURE',
    'Vérifie que TOUS les fichiers autorisés nécessaires ont été traités.',
    'Exécute les tests, inspecte le diff et corrige les régressions.',
    'Ne termine pas par « Fichier modifié » : fournis un rapport factuel avec résumé, fichiers, tests réellement exécutés, éléments non vérifiés et blocage éventuel.',
  ].join('\n');

  const engineLine = `Moteur d'exécution réel : ${engine}`
    + (routedModel ? ` (modèle ${routedModel})` : '')
    + ` · profil de routage Factory : ${routedProfile}`
    + (declaredAgent && declaredAgent !== engine
      ? ` (déclarait ${declaredAgent}, non câblé en non-interactif)`
      : '');

  const taskContext = opp.task ? JSON.stringify({
    filesToRead: opp.task.filesToRead || [],
    implementation: opp.task.implementation || '',
    tests: opp.task.tests || [],
    acceptance: opp.task.acceptance || [],
    constraints: opp.task.constraints || [],
    stopCondition: opp.task.stopCondition || '',
  }) : 'aucun';

  return [
    actionBlock,
    '',
    "# CONTEXTE (référence — la consigne d'action ci-dessus prime)",
    persona,
    '',
    '# MISSION AUTOPILOT (bornes DURES, toute sortie = annulation)',
    `Opportunité : ${opp.title || 'n/a'}`,
    `Task ID : ${opp.id || 'n/a'}`,
    `Dépôt : ${opp.repository_full_name || 'n/a'} · issue : #${opp.issue_number || 'n/a'}`,
    `Preuve : ${opp.evidence || 'n/a'}`,
    `Impact attendu : ${opp.expectedImpact || 'n/a'}`,
    `Fichiers AUTORISÉS (y rester strictement) : ${scopeFiles || 'aucun — propose seulement'}`,
    `Répertoire de travail (worktree) : ${wt} (relatif: ${wtRel})`,
    engineLine,
    '',
    "## MISSION INTÉGRALE (corps de l'issue + commentaires + contrat AUTOPILOT_TASK)",
    mission.text || "(texte de mission indisponible — ne fais rien d'inventé)",
    '',
    '## INSTRUCTIONS COMPLÉMENTAIRES',
    mission.instructions || 'aucune',
    '',
    "## CRITÈRES D'ACCEPTATION",
    mission.acceptance || opp.acceptance || 'n/a',
    '',
    '## CONTRAINTES DE LA MISSION',
    (mission.constraints && mission.constraints.length)
      ? mission.constraints.map(c => `- ${c}`).join('\n')
      : 'aucune contrainte spécifique',
    '',
    '## CONTEXTE DES TENTATIVES PRÉCÉDENTES',
    (mission.previousAttempts && mission.previousAttempts.length)
      ? mission.previousAttempts.map(a => `- ${typeof a === 'string' ? a : JSON.stringify(a)}`).join('\n')
      : 'aucune tentative précédente',
    '',
    "## MÉCANIQUE D'EXÉCUTION — BARRE DE QUALITÉ",
    '- Le scope peut contenir plusieurs fichiers : lis-les tous et traite l’ensemble du changement cohérent.',
    '- Ne modifie que les fichiers autorisés et nécessaires ; ne contourne jamais la denylist ni les protections du runner.',
    '- Un premier write/edit réussi n’est PAS une fin de mission. Termine l’implémentation, les tests, la revue du diff et le rollback.',
    '- Utilise les outils de fichiers pour écrire ; utilise le shell pour inspection, tests et builds uniquement.',
    '- Ne demande pas au fondateur une validation pour une action réversible déjà autorisée par le mandat.',
    '- Si un contrôle bloque la livraison, publie le motif exact, parque cette tâche et poursuis les tâches indépendantes autorisées.',
    '',
    '## LIVRAISON ET HUMAN GATES',
    '- Les merges et déploiements ne sont permis que par les workflows GitHub canoniques, après checks sur le SHA exact, certification PASS et rollback concret.',
    '- Aucun déploiement direct (wrangler/FTP/API), aucune écriture directe de production.',
    '- Human gate obligatoire : paiements/checkout, prix/offres, remboursements, secrets/permissions, migrations ou suppressions irréversibles, écritures D1/Supabase/RLS/Edge Functions, DNS/bindings/Workers directs, R2 write/delete, dépenses payantes et envois massifs.',
    '- Un human gate bloque uniquement la tâche concernée ; continue le travail indépendant sûr.',
    '',
    'Contexte tâche structurée : ' + taskContext,
    'Rollback OBLIGATOIRE si conversion/UI : flag query ?xxx=0 (pattern /[?&]xxx=0/.test(window.location.search)).',
    'Interdictions : paiement/checkout/mollie/paypal/stripe, public/api, workers, regions,',
    'workflows, secrets, nouvelles dépendances, dist/, traductions absentes (i18n _t obligatoire).',
    'Style : patterns existants du repo, minimal, bundle eager ≤ 210 Ko gzip.',
    failureContext ? `\n# ÉCHEC PRÉCÉDENT À CORRIGER\n${failureContext.slice(0, 3000)}` : '',
    '',
    finalReminder,
  ].join('\n');
}

module.exports = { buildAgentPrompt };
