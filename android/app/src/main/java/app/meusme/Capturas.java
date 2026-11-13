package app.meusme;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Fila persistente (SharedPreferences) de notificações capturadas, consumida pelo app web
 * via CapturaPlugin.pegarCapturas.
 *
 * O conteúdo só é armazenado para pacotes habilitados; de outros apps com "R$", apenas o nome do pacote.
 */
final class Capturas {

    private static final String PREFS = "meusme_capturas";
    private static final String FILA = "fila";
    private static final String PACOTES = "pacotes";
    private static final String CANDIDATOS = "candidatos";
    private static final String VISTAS = "vistas";
    private static final int LIMITE = 300;
    /** Janela em que a mesma notificação repostada (atualização do banco) não entra de novo. */
    static final long JANELA_REPETIDA = 10 * 60 * 1000;
    /** Linha de notificação agrupada: o banco reposta o grupo inteiro ao longo do dia, com as linhas antigas. */
    static final long JANELA_GRUPO = 24 * 60 * 60 * 1000;
    /** O registro guarda até a janela maior; cada chamada decide qual vale para ela. */
    private static final long GUARDAR_VISTAS = JANELA_GRUPO;

    static final Set<String> BANCOS_PADRAO = new HashSet<>(
        Arrays.asList("com.nu.production", "br.com.intermedium", "com.mercadopago.wallet", "com.picpay", "br.com.bradesco.next")
    );

    /** Notificado quando chega uma captura com o app em execução. */
    interface Ouvinte {
        void novaCaptura();
    }

    static Ouvinte ouvinte;

    private Capturas() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static Set<String> pacotes(Context c) {
        return new HashSet<>(prefs(c).getStringSet(PACOTES, BANCOS_PADRAO));
    }

    static void definirPacotes(Context c, Set<String> pacotes) {
        prefs(c).edit().putStringSet(PACOTES, pacotes).apply();
    }

    /**
     * true se a mesma notificação (pacote, título e texto) já foi vista nos últimos 10 minutos. Fica num registro à
     * parte da fila: depois que o app consome a fila, uma repostagem do banco ainda é reconhecida e não vira um
     * segundo lançamento.
     */
    private static boolean jaVista(Context c, String pacote, String titulo, String texto, long quando, long janela) {
        String chave = pacote + "\n" + titulo + "\n" + texto;
        try {
            JSONObject vistas = new JSONObject(prefs(c).getString(VISTAS, "{}"));
            JSONObject atuais = new JSONObject();
            java.util.Iterator<String> chaves = vistas.keys();
            while (chaves.hasNext()) {
                String k = chaves.next();
                long t = vistas.getLong(k);
                if (Math.abs(quando - t) < GUARDAR_VISTAS) atuais.put(k, t);
            }
            boolean repetida = atuais.has(chave) && Math.abs(quando - atuais.getLong(chave)) < janela;
            if (!repetida) atuais.put(chave, quando);
            prefs(c).edit().putString(VISTAS, atuais.toString()).apply();
            return repetida;
        } catch (JSONException e) {
            prefs(c).edit().remove(VISTAS).apply();
            return false;
        }
    }

    static synchronized void adicionar(Context c, String pacote, String titulo, String texto, long quando) {
        adicionar(c, pacote, titulo, texto, quando, JANELA_REPETIDA);
    }

    static synchronized void adicionar(Context c, String pacote, String titulo, String texto, long quando, long janela) {
        if (jaVista(c, pacote, titulo, texto, quando, janela)) return;
        try {
            JSONArray fila = new JSONArray(prefs(c).getString(FILA, "[]"));
            JSONObject nova = new JSONObject();
            nova.put("pacote", pacote).put("titulo", titulo).put("texto", texto).put("quando", quando);
            fila.put(nova);
            while (fila.length() > LIMITE) fila.remove(0);
            prefs(c).edit().putString(FILA, fila.toString()).apply();
        } catch (JSONException ignorada) {
            prefs(c).edit().remove(FILA).apply();
        }
        if (ouvinte != null) ouvinte.novaCaptura();
    }

    static synchronized JSONArray retirarTodas(Context c) {
        try {
            JSONArray fila = new JSONArray(prefs(c).getString(FILA, "[]"));
            prefs(c).edit().remove(FILA).apply();
            return fila;
        } catch (JSONException e) {
            prefs(c).edit().remove(FILA).apply();
            return new JSONArray();
        }
    }

    static synchronized void anotarCandidato(Context c, String pacote) {
        try {
            JSONObject candidatos = new JSONObject(prefs(c).getString(CANDIDATOS, "{}"));
            candidatos.put(pacote, candidatos.optInt(pacote, 0) + 1);
            prefs(c).edit().putString(CANDIDATOS, candidatos.toString()).apply();
        } catch (JSONException ignorada) {
            prefs(c).edit().remove(CANDIDATOS).apply();
        }
    }

    static JSONObject candidatos(Context c) {
        try {
            return new JSONObject(prefs(c).getString(CANDIDATOS, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }
}
