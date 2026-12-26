package local.nagi.immersao;

import java.net.*;
import java.io.*;
import javax.net.ssl.*;
import java.security.MessageDigest;
import java.security.cert.*;
import java.util.Locale;

/** A single desktop-issued code pins this session's TLS certificate and authorizes one transfer. */
final class Pairing {
    static void copy(InputStream in,OutputStream out,long size) throws IOException {
        byte[] bytes=new byte[131072];
        while(size>0){
            int n=in.read(bytes,0,(int)Math.min(bytes.length,size));
            if(n<0) throw new EOFException("Transferência incompleta.");
            out.write(bytes,0,n);
            size-=n;
        }
    }
    static byte[] prefix(File file,long count)throws Exception{
        MessageDigest hash=MessageDigest.getInstance("SHA-256");
        byte[] bytes=new byte[131072];
        try(FileInputStream input=new FileInputStream(file)){
            while(count>0){
                int n=input.read(bytes,0,(int)Math.min(count,bytes.length));
                if(n<=0)throw new EOFException();
                hash.update(bytes,0,n);
                count-=n;
            }
        }
        return hash.digest();
    }
    static long restart(File file, long size, DataInputStream in, DataOutputStream out)throws Exception{
        long n=Math.min(size,file.length());
        out.writeLong(n);out.flush();
        if(n>0){
            byte[] digest=new byte[32];in.readFully(digest);
            if(!MessageDigest.isEqual(prefix(file,n),digest))n=0;
            out.writeByte(n==0?0:1);out.flush();
        }
        return n;
    }
    interface Device {
        default File partial(){return null;}
        default void progress(long bytes,long total){}
        void receive(InputStream in,long len) throws Exception;
        File send() throws Exception;
        void confirm() throws Exception;
    }
    static void transfer(String connection, Device device) throws Exception {
        String[] parts=connection.trim().toLowerCase(Locale.ROOT).split("[:\\s-]+");
        if(parts.length!=4 || !parts[0].matches("[0-9.]+") || !parts[2].matches("[a-f0-9]{16}") || !parts[3].matches("[a-f0-9]{10}"))
            throw new IOException("Confira o endereço e o código mostrados no computador.");
        InetAddress host=InetAddress.getByName(parts[0]);
        if(!host.isSiteLocalAddress() && !host.isLoopbackAddress()) throw new IOException("Use a mesma rede local.");
        SSLContext context=SSLContext.getInstance("TLS");
        context.init(null,new TrustManager[]{new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String type) throws CertificateException{throw new CertificateException();}
            public void checkServerTrusted(X509Certificate[] chain,String type) throws CertificateException{
                if(chain==null || chain.length!=1)throw new CertificateException("Certificado inválido");
                chain[0].checkValidity();
                try{
                    byte[] digest=MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
                    StringBuilder pin=new StringBuilder();
                    for(int i=0;i<8;i++) pin.append(String.format(Locale.ROOT,"%02x",digest[i]));
                    if(!pin.toString().equals(parts[2]))throw new CertificateException("O código pertence a outro computador.");
                }catch(java.security.NoSuchAlgorithmException e){throw new CertificateException(e);}
            }
        }},null);
        try(SSLSocket s=(SSLSocket)context.getSocketFactory().createSocket()){
            s.connect(new InetSocketAddress(host,Integer.parseInt(parts[1])),10000);
            s.setSoTimeout(900000);
            boolean resume=android.os.Build.VERSION.SDK_INT>=29 && device.partial()!=null;
            if(resume){
                SSLParameters params=s.getSSLParameters();
                params.setApplicationProtocols(new String[]{"nagi-works/2"});
                s.setSSLParameters(params);
            }
            s.startHandshake();
            resume=resume && "nagi-works/2".equals(s.getApplicationProtocol());
            DataOutputStream out=new DataOutputStream(new BufferedOutputStream(s.getOutputStream(),131072));
            DataInputStream in=new DataInputStream(new BufferedInputStream(s.getInputStream(),131072));
            out.writeBytes(parts[3]);out.flush();
            long length=in.readLong();
            if(length>0){
                if(resume){
                    if(length>(64L<<30))throw new IOException("Pacote muito grande.");
                    File part=device.partial();
                    long received=restart(part,length,in,out);
                    if(length-received>part.getParentFile().getUsableSpace())throw new IOException("São necessários mais "+((length-received+1048575)/1048576)+" MB para receber o pacote.");
                    device.progress(received,length);
                    try(FileOutputStream f=new FileOutputStream(part,received>0)){
                        f.getChannel().truncate(received);
                        while(received<length){
                            long n=Math.min(4<<20,length-received);
                            copy(in,f,n);received+=n;device.progress(received,length);
                        }
                        f.getFD().sync();
                    }
                    device.receive(null,length);
                }else device.receive(new FilterInputStream(in){
                    long bytes,stamp;
                    public int read(byte[] b,int off,int n)throws IOException{
                        int read=super.read(b,off,n);
                        if(read>0){bytes+=read;long now=System.nanoTime();
                            if(bytes==length||now-stamp>250000000){device.progress(bytes,length);stamp=now;}}
                        return read;
                    }
                },length);
                out.writeByte(1);out.flush();
            }else if(length==0){
                File zip=device.send();
                try(FileInputStream f=new FileInputStream(zip)){
                    out.writeLong(zip.length());long size=zip.length(),sent=0;
                    if(resume){
                        out.flush();long offset=in.readLong();
                        if(offset<0||offset>size)throw new IOException("Posição inválida.");
                        if(offset>0){
                            out.write(prefix(zip,offset));out.flush();
                            if(in.readUnsignedByte()==1){sent=offset;f.getChannel().position(sent);}
                        }
                        device.progress(sent,size);
                    }
                    while(sent<size){
                        long n=Math.min(4<<20,size-sent);
                        copy(f,out,n);sent+=n;device.progress(sent,size);
                    }out.flush();
                    if(in.read()!=1)throw new IOException("O computador não confirmou o envio.");
                    device.confirm();
                }finally{zip.delete();}
            }else throw new IOException("Tamanho de arquivo inválido.");
        }
    }
}
