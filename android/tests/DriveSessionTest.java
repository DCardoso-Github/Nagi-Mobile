package local.nagi.immersao;

import org.junit.Test;
import static org.junit.Assert.*;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class DriveSessionTest {
    private final List<String> events = new ArrayList<>();
    private boolean consent;
    private int issue;
    private final DriveSession session = new DriveSession(new DriveSession.Identity() {
        public String authorize(String account, boolean interactive) throws IOException {
            events.add(account + (interactive ? " choose" : " silent"));
            if (!consent && !interactive) throw new IOException("need consent");
            consent = true;
            return "test" + (++issue);
        }
        public void invalidate(String token) { events.add("clear " + token); }
    });

    @Test public void silentLaunchNeverShowsConsent() {
        assertThrows(IOException.class, () -> session.begin("one", false));
        assertEquals(Arrays.asList("one silent"), events);
    }

    @Test public void refreshOnceThenReuseForNextChunk() throws Exception {
        session.begin("one", true);
        session.send("one", token -> {
            events.add("upload " + token);
            if (token.equals("test1")) throw new DriveSession.Unauthorized();
            return true;
        });
        assertEquals("test2", session.send("one", token -> token));
        assertEquals(Arrays.asList("one choose", "upload test1", "clear test1", "one silent", "upload test2"), events);
    }

    @Test public void secondRefusalStopsAndForgets() throws Exception {
        session.begin("one", true);
        assertThrows(IOException.class, () -> session.send("one", token -> { throw new DriveSession.Unauthorized(); }));
        assertEquals(Arrays.asList("one choose", "clear test1", "one silent", "clear test2"), events);
        consent = false;
        assertThrows(IOException.class, () -> session.send("one", token -> { fail(); return null; }));
    }

    @Test public void logoutAndAccountSwitchDropPriorAccess() throws Exception {
        session.begin("one", true);
        assertEquals("test2", session.send("two", token -> token));
        session.forget();
        assertEquals("test3", session.send("two", token -> token));
        assertEquals(Arrays.asList("one choose", "two silent", "two silent"), events);
    }

    @Test public void ambiguousNetworkErrorDoesNotReplayWrites() throws Exception {
        session.begin("one", true);
        assertThrows(IOException.class, () -> session.send("one", token -> {
            events.add("post");
            throw new IOException("network");
        }));
        assertEquals(Arrays.asList("one choose","post"), events);
    }
}
