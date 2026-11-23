// Backward-compatible template facade re-exporting from dynamic templateLoader
export {
  TEMPLATE_PACKS,
  TEMPLATE_GROUPS,
  CATEGORIES,
  loadTemplatePack,
  loadAllTemplates,
  searchTemplates,
} from './templateLoader';

// Eager fallback pack for immediate synchronous rendering if needed
import generalPack from '../data/templates/general.json';
import codingPack from '../data/templates/coding-qa.json';

export const DEFAULT_TEMPLATES = [...codingPack, ...generalPack];
