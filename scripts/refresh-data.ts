import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import baseline from '../src/data/listings-baseline.json' with { type: 'json' };
import { tools } from '../src/data/tools.ts';
import { checkBaseline, listingIds } from '../src/lib/listings/baseline.ts';
import { loadListings } from '../src/lib/listings/index.ts';
import { loadCatalogue } from '../src/lib/peppi/catalogue.ts';
import { loadToolMetadata } from '../src/lib/research-tools.ts';
import { catalogueSchema, dataDir, getToolMetadata, listingsSchema } from '../src/lib/snapshots.ts';
import { toolMetadataSchema } from '../src/lib/tool-metadata.ts';
import { replaceDirectory } from './staged-directory.ts';

export async function refreshData({ target = dataDir, workspace = '.site-work', approved = baseline as Record<string, string[]>,
  listings = loadListings, catalogue = loadCatalogue, metadata = loadToolMetadata } = {}) {
  await replaceDirectory(target, async staging => {
    // Check editorial decisions first, before doing the slower Peppi import.
    const records = listingsSchema.parse(await listings());
    checkBaseline(approved, listingIds(records));
    const courses = catalogueSchema.parse(await catalogue());
    const toolMetadata = toolMetadataSchema.parse(await metadata(tools, await getToolMetadata(target)));
    for (const [file, value] of [['listings', records], ['courses', courses], ['tool-metadata', toolMetadata]] as const) {
      await writeFile(join(staging, file + '.json'), JSON.stringify(value, null, 2) + '\n');
    }
  }, workspace);
}

if (import.meta.main) {
  await refreshData();
  console.log(`Updated ${dataDir}. Run vp run build to render the site.`);
}
