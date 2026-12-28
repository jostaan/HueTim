import fs from 'node:fs';
import { Router } from 'express';
import { GENRES } from '../data/genres.ts';
import { IDEA_GROUPS, STATIC_IDEAS } from '../data/ideas.ts';
import { STYLES } from '../data/styles.ts';
import { requireAuth } from '../middleware/auth.ts';
import type { GlossaryEntry } from '../utils/glossary.ts';

export const metaRouter = Router();

let cachedGlossarySeed: GlossaryEntry[] | null = null;

function loadGlossarySeed(): GlossaryEntry[] {
  if (!cachedGlossarySeed) {
    const seedUrl = new URL('../data/glossary.seed.json', import.meta.url);
    const raw = fs.readFileSync(seedUrl, 'utf8');
    cachedGlossarySeed = JSON.parse(raw) as GlossaryEntry[];
  }
  return cachedGlossarySeed;
}

metaRouter.get('/genres', requireAuth, (_req, res) => {
  res.json({
    items: GENRES.map((genre) => ({
      id: genre.id,
      name: genre.name,
      groupId: genre.groupId,
      groupName: genre.groupName,
      colorIndex: genre.colorIndex,
      purpose: genre.purpose,
      lengthGuide: genre.lengthGuide,
    })),
  });
});

metaRouter.get('/styles', requireAuth, (_req, res) => {
  res.json({
    items: STYLES.map((style) => ({
      id: style.id,
      code: style.code,
      name: style.name,
      colorIndex: style.colorIndex,
      soul: style.soul,
    })),
  });
});

metaRouter.get('/glossary-seed', requireAuth, (_req, res) => {
  res.json({
    items: loadGlossarySeed(),
  });
});

metaRouter.get('/ideas', requireAuth, (_req, res) => {
  res.json({
    groups: IDEA_GROUPS,
    items: STATIC_IDEAS,
  });
});
