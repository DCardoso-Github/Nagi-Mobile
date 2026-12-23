package local.nagi.immersao;

import static org.junit.Assert.*;
import java.io.*;
import java.util.*;
import org.junit.Test;

public class ChapterTest {
    private static byte[] bytes(int... values){
        ByteArrayOutputStream dest=new ByteArrayOutputStream();
        for(int v:values)dest.write(v);
        return dest.toByteArray();
    }
    private static byte[] join(byte[]... parts)throws IOException{
        ByteArrayOutputStream dest=new ByteArrayOutputStream();
        for(byte[] p:parts)dest.write(p);
        return dest.toByteArray();
    }
    private static byte[] element(byte[] id,byte[] contents)throws IOException{
        return join(id,bytes(0x80|contents.length),contents);
    }
    private static byte[] box(String tag,byte[] contents)throws IOException{
        return join(bytes(0,0,0,8+contents.length),tag.getBytes("UTF-8"),contents);
    }
    @Test public void readMatroska()throws Exception{
        File f=File.createTempFile("chapters",".mkv");
        try{
            byte[] start=element(bytes(0x91),bytes(0x3b,0x9a,0xca,0));
            byte[] end=element(bytes(0x92),bytes(0x02,0x54,0x0b,0xe4,0));
            byte[] name=element(bytes(0x80),element(bytes(0x85),"オープニング".getBytes("UTF-8")));
            byte[] edition=element(bytes(0x45,0xb9),element(bytes(0xb6),join(start,end,name)));
            try(FileOutputStream out=new FileOutputStream(f)){
                out.write(element(bytes(0x18,0x53,0x80,0x67),element(bytes(0x10,0x43,0xa7,0x70),edition)));
            }
            List<String> marks=new ArrayList<>();
            MatroskaTiming.chapters(f,(s,e,nameTag)->marks.add(s+" "+e+" "+nameTag));
            assertEquals(Collections.singletonList("1.0 10.0 オープニング"),marks);
        }finally{f.delete();}
    }
    @Test public void readMp4()throws Exception{
        File f=File.createTempFile("chapters",".mp4");
        try{
            byte[] list=bytes(1,0,0,0,0,0,0,0,1,0,0,0,0,0,0x98,0x96,0x80,2,'E','D');
            try(FileOutputStream out=new FileOutputStream(f)){
                out.write(box("mdat",bytes(1,2,3)));
                out.write(box("moov",box("udta",box("chpl",list))));
            }
            List<String> marks=new ArrayList<>();
            Mp4Chapters.read(f,(s,e,title)->marks.add(s+" "+title));
            assertEquals(Collections.singletonList("1.0 ED"),marks);
        }finally{f.delete();}
    }
}
