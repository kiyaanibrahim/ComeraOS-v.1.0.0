import { writeFileSync } from "node:fs"
import { resolve } from "node:path"

import { starterThemes } from "../src/lib/constella/themes/index"

function sqlString(value: string) {
  return `'${value.replace(/'/g, "''")}'`
}

const statements = starterThemes.map((theme, index) => {
  const files = JSON.stringify(theme.files)
  const preview = JSON.stringify(theme.preview)
  return `insert into public.theme_catalog (slug, name, description, preview, files, created_at, price, currency)
values (
  ${sqlString(theme.slug)},
  ${sqlString(theme.name)},
  ${sqlString(theme.description)},
  ${sqlString(preview)}::jsonb,
  ${sqlString(files)}::jsonb,
  now() + interval '${index} seconds',
  0,
  'MVR'
)
on conflict (slug) do update
set name = excluded.name,
    description = excluded.description,
    preview = excluded.preview,
    files = excluded.files;`
})

const sql = `-- Add original Comera themes to the marketplace catalog.

${statements.join("\n\n")}

update public.theme_catalog set price = 0, currency = 'MVR' where slug in ('harbor', 'atelier', 'counter');
update public.theme_catalog set price = 890, currency = 'MVR' where slug = 'market';
`

const out = resolve(process.cwd(), "../supabase/migrations/20261230191000_theme_catalog_more.sql")
writeFileSync(out, sql)
console.log(`Wrote ${out}`)
