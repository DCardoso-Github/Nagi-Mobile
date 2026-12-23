package local.nagi.immersao;

import java.io.IOException;

/** Used exclusively on the serial Drive worker. No OAuth tokens cross the WebView bridge. */
final class DriveSession {
    interface Identity {
        String authorize(String account, boolean interactive) throws Exception;
        void invalidate(String token) throws Exception;
    }
    interface Send {
        Object send(String token) throws Exception;
    }
    static final class Unauthorized extends IOException {}

    private final Identity identity;
    private String account, access;

    DriveSession(Identity identity) { this.identity = identity; }

    void forget() { account = access = null; }

    void begin(String selected, boolean interactive) throws Exception {
        // Recheck consent at the start of each sync, not once for every 4 MiB block.
        forget();
        access = identity.authorize(selected, interactive);
        account = selected;
    }

    Object send(String selected, Send transport) throws Exception {
        if (!selected.equals(account) || access == null) begin(selected, false);
        for (int attempt = 0; ; attempt++) {
            try {
                return transport.send(access);
            } catch (Unauthorized expired) {
                String stale = access;
                forget();
                identity.invalidate(stale);
                if (attempt != 0) throw new IOException("Nagi · O Drive recusou o acesso. Confira a conta e toque em “Sincronizar agora”.");
                begin(selected, false);
            }
        }
    }
}
