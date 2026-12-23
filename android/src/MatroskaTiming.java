package local.nagi.immersao;

import java.io.*;
import java.nio.charset.StandardCharsets;

/** Read only Matroska track metadata and block timestamps, including ASS and PGS.
 * Some Android extractors omit subtitle tracks. Never decode or copy video frames. */
final class MatroskaTiming {
    interface Output {
        void track(int number,String language,String codec) throws Exception;
        void span(double start,double end) throws Exception;
    }
    private final RandomAccessFile in;
    private final byte[] buffer = new byte[8192];
    private final int selected;
    private final Output out;
    private long pos, base = -1, end;
    private int available, emitted;
    private double scale = .001;

    static void read(File file,int track,Output out)throws Exception {
        try(RandomAccessFile in = new RandomAccessFile(file,"r")){
            new MatroskaTiming(in,track,out).segment(in.length());
        }
    }
    private MatroskaTiming(RandomAccessFile file,int track,Output out) {
        in=file; selected=track; this.out=out;
    }
    private int next()throws IOException {
        if(base<0 || pos<base || pos>=base+available){
            in.seek(pos);
            base=pos;
            available=in.read(buffer);
            if(available<=0)throw new EOFException();
        }
        return buffer[(int)(pos++-base)]&255;
    }
    private long vint(boolean id)throws IOException {
        int head=next(),mask=128,n=1;
        if(head==0)throw new IOException();
        while((head&mask)==0){ mask>>=1; n++; }
        if(id && n>4)throw new IOException();
        long value=id?head:head&(mask-1);
        for(int j=1;j<n;j++)value=value*256+next();
        return !id && value==(1L<<(7*n))-1 ? -1 : value;
    }
    private int header(long bound)throws IOException {
        if(Thread.interrupted())throw new InterruptedIOException();
        int id=(int)vint(true);
        long size=vint(false);
        if(size<0 && id!=0x18538067 && id!=0x1f43b675)throw new IOException();
        if(pos>bound || size>bound-pos)throw new IOException();
        end=size<0?bound:pos+size;
        return id;
    }
    private long integer()throws IOException {
        if(end-pos>8)throw new IOException();
        long value=0;
        while(pos<end)value=value*256+next();
        if(value<0)throw new IOException();
        return value;
    }
    private String label()throws IOException {
        byte[] bytes=new byte[(int)Math.min(96,end-pos)];
        for(int j=0;j<bytes.length;j++)bytes[j]=(byte)next();
        return new String(bytes,StandardCharsets.UTF_8).trim();
    }
    interface Chapter { void add(double start, double end, String title) throws Exception; }

    static void chapters(File file, Chapter output) throws Exception {
        try(RandomAccessFile in=new RandomAccessFile(file,"r")){
            MatroskaTiming parser=new MatroskaTiming(in,-1,null);
            long limit=in.length();
            for(int count=0;parser.pos<limit && count<100000;count++){
                int id=parser.header(limit);
                if(id==0x18538067){limit=parser.end;continue;}
                if(id==0x1043a770){
                    parser.editions(parser.end,output);
                    return;
                }
                parser.pos=parser.end; // Seek over clusters without decoding frames.
            }
        }
    }
    private void editions(long limit,Chapter output)throws Exception {
        for(int i=0;i<256 && pos<limit;i++){
            int id=header(limit);
            long stop=end;
            if(id==0x45b9){
                // Only the first, non-ordered edition uses the raw video timeline.
                long start=pos;
                for(int k=0;k<4096 && pos<stop;k++){
                    if(header(stop)==0x45dd && integer()!=0)return;
                    pos=end;
                }
                pos=start;
                for(int k=0;k<4096 && pos<stop;k++){
                    int item=header(stop);
                    long finish=end;
                    if(item==0xb6)atom(finish,output);
                    pos=finish;
                }
                return;
            }
            pos=stop;
        }
    }
    private void atom(long limit,Chapter output)throws Exception {
        double from=-1,to=0;
        String title="";
        for(int j=0;j<256 && pos<limit;j++){
            int id=header(limit);
            long stop=end;
            if(id==0x91)from=integer()/1e9;
            if(id==0x92)to=integer()/1e9;
            if(id==0x4598 && integer()==0)return;
            if(id==0x80 && title.isEmpty()){
                for(int i=0;i<32 && pos<stop;i++){
                    if(header(stop)==0x85)title=label();
                    pos=end;
                }
            }
            pos=stop;
        }
        if(from>=0)output.add(from,to,title);
    }
    private void segment(long bound)throws Exception {
        while(pos<bound){
            int id=header(bound);
            long stop=end;
            if(id==0x18538067){bound=stop;continue;}
            if(id==0x1549a966){
                while(pos<stop){
                    if(header(stop)==0x2ad7b1)scale=integer()/1e9;
                    pos=end;
                }
            }else if(id==0x1654ae6b && selected==-2){
                while(pos<stop){
                    int kind=header(stop);
                    long finish=end;
                    if(kind==0xae)track(finish);
                    pos=finish;
                }
                return;
            }else if(id==0x1f43b675 && selected>=0)cluster(stop);
            pos=stop;
        }
    }
    private void track(long bound)throws Exception {
        int number=0,type=0;
        String lang="und",codec="";
        while(pos<bound){
            switch(header(bound)){
                case 0xd7: number=(int)integer();break;
                case 0x83: type=(int)integer();break;
                case 0x22b59c: case 0x22b59d: lang=label();break;
                case 0x86: codec=label();break;
            }
            pos=end;
        }
        if(type==17 && number>0)out.track(number,lang,codec.replace("S_TEXT/",""));
    }
    private void cluster(long bound)throws Exception {
        long time=0;
        while(pos<bound){
            int id=header(bound);
            long stop=end;
            if(id==0xe7)time=integer();
            else if(id==0xa0 || id==0xa3) {
                long start=-1,duration=0;
                while(pos<stop){
                    int item=id==0xa3?0xa1:header(stop);
                    if(item==0xa1 && vint(false)==selected && end-pos>=3){
                        start=time+(short)((next()<<8)|next());
                    }else if(item==0x9b)duration=integer();
                    pos=end;
                }
                if(start>=0){
                    if(++emitted>50000)throw new IOException();
                    double s=start*scale;
                    out.span(s,s+(duration>0?duration*scale:2));
                }
            }
            pos=stop;
        }
    }
}
