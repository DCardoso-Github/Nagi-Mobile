package local.nagi.immersao;

import android.accounts.Account;
import android.accounts.AccountManager;
import android.app.Activity;
import android.content.Intent;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Tasks;
import java.io.IOException;
import java.util.Collections;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** All waits happen on Drive.worker. Only an explicit user action may open a system dialog. */
final class GoogleDriveAuth implements DriveSession.Identity {
    static final String SCOPE = "https://www.googleapis.com/auth/drive.appdata";
    private static final int PICK = 516, CONSENT = 517;
    private static final String CANCEL = "Nagi · Autorização cancelada. Seus dados locais foram mantidos.";
    private final Main app;
    private volatile CompletableFuture<Intent> pending;
    private volatile int waitingFor;
    private AuthorizationClient client;

    GoogleDriveAuth(Main app) { this.app = app; }

    boolean result(int request, int result, Intent data) {
        if (request != PICK && request != CONSENT) return false;
        CompletableFuture<Intent> task = pending;
        if (task != null && request == waitingFor) {
            if (result == Activity.RESULT_OK && data != null) task.complete(data);
            else task.completeExceptionally(new IOException(CANCEL));
        }
        return true;
    }

    void close() {
        CompletableFuture<Intent> task = pending;
        if (task != null) task.cancel(false);
    }

    private Intent show(int request, AuthorizationResult auth) throws Exception {
        CompletableFuture<Intent> task = new CompletableFuture<>();
        waitingFor = request;
        pending = task;
        try {
            app.runOnUiThread(() -> {
                if (pending != task || task.isDone()) return;
                try {
                    if (app.isFinishing() || app.isDestroyed()) throw new IOException(CANCEL);
                    if (request == PICK) {
                        // Pin later silent requests to the selected account, even if the device default changes.
                        Intent picker = AccountManager.newChooseAccountIntent(null, null,
                            new String[]{"com.google"}, null, null, null, null);
                        app.startActivityForResult(picker, PICK);
                    } else {
                        app.startIntentSenderForResult(auth.getPendingIntent().getIntentSender(),
                            CONSENT, null, 0, 0, 0);
                    }
                } catch (Exception err) {
                    task.completeExceptionally(new IOException("Nagi · Não foi possível abrir a autorização. Confira o Google Play Services."));
                }
            });
            return task.get(3, TimeUnit.MINUTES);
        } catch (ExecutionException e) {
            throw (IOException)e.getCause();
        } catch (TimeoutException e) {
            throw new IOException("Nagi · O tempo para autorizar a conta terminou. Tente novamente.");
        } finally {
            pending = null;
        }
    }

    private AuthorizationClient client() throws IOException {
        if (client == null) {
            int status = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(app);
            if (status != ConnectionResult.SUCCESS) {
                throw new IOException("Nagi · Para usar o Drive, ative ou atualize o Google Play Services neste dispositivo.");
            }
            client = Identity.getAuthorizationClient(app);
        }
        return client;
    }

    String choose() throws Exception {
        client();
        String name = show(PICK, null).getStringExtra(AccountManager.KEY_ACCOUNT_NAME);
        if (name == null || name.isEmpty()) throw new IOException(CANCEL);
        return name;
    }

    static IOException consentRequired() {
        return new IOException("Nagi · Toque em “Sincronizar agora” para autorizar o Google Drive novamente.");
    }

    @Override public String authorize(String account, boolean interactive) throws Exception {
        if (account.isEmpty()) throw new IOException("Nagi · Desconecte e escolha a conta do Google novamente.");
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setAccount(new Account(account, "com.google"))
            .setRequestedScopes(Collections.singletonList(new Scope(SCOPE)))
            .setOptOutIncludingGrantedScopes(true)
            .build();
        try {
            AuthorizationResult auth = Tasks.await(client().authorize(request), 45, TimeUnit.SECONDS);
            if (auth.hasResolution()) {
                if (!interactive) throw consentRequired();
                auth = client().getAuthorizationResultFromIntent(show(CONSENT, auth));
            }
            String token = auth.getAccessToken();
            if (token == null || token.isEmpty() || !auth.getGrantedScopes().contains(SCOPE))
                throw new IOException("Nagi · Autorize o acesso aos dados da Nagi no Google Drive.");
            return token;
        } catch (ExecutionException e) {
            throw problem(e.getCause());
        } catch (ApiException e) {
            throw problem(e);
        } catch (TimeoutException e) {
            throw new IOException("Nagi · O Google demorou a responder. Verifique a conexão e tente novamente.");
        }
    }

    @Override public void invalidate(String token) throws Exception {
        try {
            Tasks.await(client().clearToken(ClearTokenRequest.builder().setToken(token).build()), 20, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
            throw problem(e.getCause());
        }
    }

    private static IOException problem(Throwable cause) {
        if (cause instanceof ApiException) {
            switch (((ApiException)cause).getStatusCode()) {
                case CommonStatusCodes.CANCELED: return new IOException(CANCEL);
                case CommonStatusCodes.NETWORK_ERROR: return new IOException("Nagi · Sem conexão com o Google. Tente novamente quando estiver online.");
                case CommonStatusCodes.DEVELOPER_ERROR: return new IOException("Nagi · O Google não reconheceu esta instalação. Atualize pelo canal oficial da Nagi.");
                case CommonStatusCodes.SIGN_IN_REQUIRED: return new IOException("Nagi · Verifique a conta do Google no Android e toque em “Sincronizar agora”.");
            }
        }
        return new IOException("Nagi · Não foi possível autorizar o Drive. Verifique a conta e o Google Play Services.");
    }
}
