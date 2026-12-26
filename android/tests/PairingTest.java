package local.nagi.immersao;

import static org.junit.Assert.*;
import org.junit.Test;
import java.io.*;
import java.security.MessageDigest;

public class PairingTest {
    @Test public void resumeChecksBytesNotOnlySize() throws Exception {
        File file=File.createTempFile("network","partial");
        try{
            byte[] original={1,2,3,4};
            try(FileOutputStream out=new FileOutputStream(file)){out.write(original);}
            for(boolean match:new boolean[]{true,false}){
                byte[] remote=original.clone();
                if(!match)remote[3]=5;
                byte[] digest=MessageDigest.getInstance("SHA-256").digest(remote);
                ByteArrayOutputStream reply=new ByteArrayOutputStream();
                long offset=Pairing.restart(file,8,new DataInputStream(new ByteArrayInputStream(digest)),new DataOutputStream(reply));
                assertEquals(match?4:0,offset);
                DataInputStream response=new DataInputStream(new ByteArrayInputStream(reply.toByteArray()));
                assertEquals(4,response.readLong());
                assertEquals(match?1:0,response.readByte());
            }
        }finally{file.delete();}
    }
}
