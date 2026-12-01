// Copia o .wasm do web-ifc para public/web-ifc/ (servido pelo próprio site, sem CDN de terceiros).
// Roda antes do dev e do build (predev/prebuild); a pasta fica fora do git.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const destino = join(raiz, "public", "web-ifc");
mkdirSync(destino, { recursive: true });
for (const arquivo of ["web-ifc.wasm", "web-ifc-mt.wasm"])
  copyFileSync(join(raiz, "node_modules", "web-ifc", arquivo), join(destino, arquivo));
console.log("web-ifc: .wasm copiado para public/web-ifc/");
