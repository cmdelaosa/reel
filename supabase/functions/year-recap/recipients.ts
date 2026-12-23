// A quién se le hace y se le manda el resumen del año.
//
// DE MOMENTO SOLO A CARLOS, y es una decisión suya (23-dic-2026): quiere ver cómo
// queda antes de que le llegue a nadie. Por eso es una lista escrita aquí y no un
// parámetro de la petición ni un secreto: `/send` no acepta destinatarios, así
// que ningún comando mal copiado puede escribir al resto, y abrirlo a todos pasa
// por una PR que se lee.
//
// El idioma va con cada uno porque el servidor no lo sabe: vive en los ajustes
// del navegador, y el país del perfil no lo dice.

export type Lang = "en" | "es";
export interface Recipient { handle: string; lang: Lang }

export const RECIPIENTS: readonly Recipient[] = [{ handle: "cmdelaosa", lang: "es" }];
