/* El punto de entrada del Worker que sirve Reel.
 *
 * Casi todo lo que se pide son ficheros del build, y de eso se encarga el
 * binding de assets — que además los sirve sin pasar por aquí salvo en las
 * rutas de `run_worker_first` (ver wrangler.jsonc). Las rutas que son código son
 * dos: la vuelta de Steam (steamReturn.ts) y los resúmenes del año compartidos
 * (recapShare.ts). El porqué de cada una está en su fichero.
 *
 * Aquí NO puede haber nada más que el manejador: el runtime de Workers rechaza
 * cualquier otro `export` del punto de entrada al arrancar, con «Incorrect type
 * for map entry … not of type 'function or ExportedHandler'». Por eso la ruta y
 * su lógica viven en el módulo de al lado, que además es el que puede importar
 * un test.
 */
import { isRecapPath, recapShare } from "@/worker/recapShare";
import { RETURN_PATH, steamReturn, type Env } from "@/worker/steamReturn";

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === RETURN_PATH) return steamReturn(request, env);
    if (isRecapPath(pathname)) return recapShare(request, env);
    return env.ASSETS.fetch(request);
  },
};
