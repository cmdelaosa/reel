import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useAuth } from "@/features/auth/AuthProvider";
import { DEFAULT_SHARE, type Recap, type ShareOptions } from "@/domain/yearRecap";
import { lang, setLangOverride } from "@/lib/locale";
import { supabase } from "@/lib/supabase";

/* El resumen del año contra el servidor (0108). La foto se calcula una vez en
   `year-recap` y aquí solo se lee; lo único que escribe el cliente es si se
   comparte y qué se enseña. */

const medium = z.enum(["tv", "movie", "game"]);
const title = z.object({
  kind: medium, name: z.string(), nameEs: z.string().nullish(), poster: z.string().nullish(),
});
const play = title.extend({ minutes: z.number().optional(), date: z.string().optional(), score: z.number().nullish() });
const versus = title.extend({ score: z.number(), average: z.number() }).nullish();
const genreNames = z.array(z.string());

const recapSchema = z.object({
  year: z.number(),
  totals: z.object({
    tvMinutes: z.number(), movieMinutes: z.number(),
    episodes: z.number(), shows: z.number(), movies: z.number(), games: z.number(),
  }).optional(),
  days: z.record(z.string(), medium).optional(),
  months: z.array(z.number()).optional(),
  weekdays: z.array(z.number()).optional(),
  hours: z.array(z.number()).optional(),
  shows: z.array(title.extend({
    episodes: z.number().optional(), minutes: z.number().optional(), seasons: z.number().optional(),
  })).optional(),
  movies: z.array(play).optional(),
  games: z.array(play).optional(),
  mostPlayed: title.extend({ minutes: z.number() }).nullish(),
  genres: z.array(z.object({
    name: z.string(), share: z.number(), episodes: z.number().optional(), shows: z.array(title),
  })).optional(),
  ratings: z.number().optional(),
  versus: z.object({ above: versus, below: versus }).optional(),
  imported: z.object({
    shows: z.number(), movies: z.number(), games: z.number(), since: z.number().nullish(),
    genres: z.object({ tv: genreNames, movie: genreNames, game: genreNames }),
    covers: z.array(title),
  }).optional(),
  friends: z.object({
    count: z.number(), onlyYou: z.array(title), together: z.array(title.extend({ friends: z.number() })),
  }).optional(),
});

const optionsSchema = z.object({
  titles: z.boolean(), amounts: z.boolean(), ratings: z.boolean(), days: z.boolean(), schedule: z.boolean(),
});
const rowSchema = z.object({
  data: recapSchema, share_token: z.string().nullable(), share_opts: optionsSchema.nullable(),
});

export interface OwnRecap { recap: Recap; token: string | null; options: ShareOptions }

const recapKey = (uid: string | undefined, year: number) => ["yearRecap", uid, year] as const;

/** Tu resumen de ese año, o null si no hay ninguno hecho. */
export function useYearRecap(year: number) {
  const { session } = useAuth();
  const uid = session?.user.id;
  return useQuery({
    queryKey: recapKey(uid, year),
    enabled: Boolean(uid) && Number.isInteger(year),
    staleTime: Infinity,
    queryFn: async (): Promise<OwnRecap | null> => {
      const { data, error } = await supabase
        .from("year_recaps").select("data, share_token, share_opts").eq("year", year).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const row = rowSchema.parse(data);
      return { recap: row.data, token: row.share_token, options: row.share_opts ?? DEFAULT_SHARE };
    },
  });
}

const images = () => supabase.storage.from("recaps");

/** Crea el enlace o cambia lo que enseña.
 *
 *  La imagen vieja se borra ANTES de cambiar las opciones: quien apaga «mi
 *  cuadrícula de días» no puede dejar la cuadrícula en la vista previa si la
 *  subida de la nueva falla. Un enlace sin imagen se pega igual; una imagen que
 *  enseña lo que ya no se comparte, no. */
export function useShareRecap(year: number) {
  const qc = useQueryClient();
  const { session } = useAuth();
  const key = recapKey(session?.user.id, year);
  return useMutation({
    mutationFn: async ({ options, token, image }: {
      options: ShareOptions; token: string | null; image: (options: ShareOptions) => Promise<Blob>;
    }): Promise<string> => {
      if (token) {
        const { error } = await images().remove([`${token}.png`]);
        if (error) throw error;
      }
      const { data, error } = await supabase.rpc("rpc_share_recap", { p_year: year, p_opts: options, p_lang: lang() });
      if (error) throw error;
      const next = z.string().parse(data);
      try {
        await images().upload(`${next}.png`, await image(options), { contentType: "image/png", upsert: true });
      } catch {
        /* sin vista previa, pero el enlace ya funciona */
      }
      return next;
    },
    onSuccess: (token, { options }) =>
      qc.setQueryData<OwnRecap | null>(key, (old) => (old ? { ...old, token, options } : old)),
  });
}

export function useUnshareRecap(year: number) {
  const qc = useQueryClient();
  const { session } = useAuth();
  const key = recapKey(session?.user.id, year);
  return useMutation({
    mutationFn: async (token: string) => {
      // Antes de soltar el token, que es por lo que la política reconoce al
      // dueño. Si falla da igual: sin enlace vivo la imagen no se sirve.
      await images().remove([`${token}.png`]);
      const { error } = await supabase.rpc("rpc_unshare_recap", { p_year: year });
      if (error) throw error;
    },
    onSuccess: () => qc.setQueryData<OwnRecap | null>(key, (old) => (old ? { ...old, token: null } : old)),
  });
}

const sharedSchema = recapSchema.extend({
  name: z.string(), handle: z.string(), lang: z.enum(["en", "es"]), opts: optionsSchema,
});
export type SharedRecap = Recap & z.infer<typeof sharedSchema>;

/** El resumen de otra persona por su enlace. Sin sesión: contesta la edge
 *  function, que ya manda solo lo que su dueño eligió. */
export function useSharedRecap(token: string) {
  return useQuery({
    queryKey: ["sharedRecap", token],
    staleTime: Infinity,
    queryFn: async (): Promise<SharedRecap | null> => {
      // Hasta saber en qué idioma se compartió, el del navegador de quien mira.
      setLangOverride(navigator.language.startsWith("es") ? "es" : "en");
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/year-recap?t=${encodeURIComponent(token)}`,
      );
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`year-recap ${res.status}`);
      const recap = sharedSchema.parse(await res.json());
      setLangOverride(recap.lang);
      return recap;
    },
  });
}
