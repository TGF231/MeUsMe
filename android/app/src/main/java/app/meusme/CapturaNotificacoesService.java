package app.meusme;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * NotificationListenerService: enfileira notificações dos apps de banco habilitados.
 * Funciona com o app fechado (o sistema mantém o serviço vinculado).
 */
public class CapturaNotificacoesService extends NotificationListenerService {

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        String pacote = sbn.getPackageName();
        if (pacote.equals(getPackageName()) || sbn.isOngoing()) return;
        Notification n = sbn.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        Bundle extras = n.extras;
        String titulo = texto(extras.getCharSequence(Notification.EXTRA_TITLE));
        String texto = texto(extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
        if (texto.isEmpty()) texto = texto(extras.getCharSequence(Notification.EXTRA_TEXT));

        // Estilo caixa de entrada: alguns bancos juntam várias movimentações numa notificação, uma por linha.
        // Cada linha com valor é uma movimentação; o resumo ("3 novas compras") fica de fora.
        CharSequence[] linhas = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        java.util.List<String> comValor = new java.util.ArrayList<>();
        if (linhas != null) {
            for (CharSequence l : linhas) {
                String s = texto(l);
                if (s.contains("R$")) comValor.add(s);
            }
        }
        if (comValor.isEmpty() && !(titulo + " " + texto).contains("R$")) return;

        if (!Capturas.pacotes(this).contains(pacote)) {
            Capturas.anotarCandidato(this, pacote);
            return;
        }
        if (comValor.size() > 1) {
            // Um milissegundo a mais por linha: duas compras de mesmo valor no grupo não viram a mesma chave no app.
            for (int i = 0; i < comValor.size(); i++) Capturas.adicionar(this, pacote, titulo, comValor.get(i), sbn.getPostTime() + i, Capturas.JANELA_GRUPO);
        } else {
            Capturas.adicionar(this, pacote, titulo, comValor.size() == 1 && !texto.contains("R$") ? comValor.get(0) : texto, sbn.getPostTime());
        }
    }

    private static String texto(CharSequence cs) {
        return cs == null ? "" : cs.toString().trim();
    }
}
