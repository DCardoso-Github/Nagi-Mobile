package local.nagi.immersao;

import java.io.*;
import java.nio.charset.StandardCharsets;

/** Nero chapter list, stored by FFmpeg in moov/udta/chpl. */
final class Mp4Chapters {
    static void read(File file, MatroskaTiming.Chapter output) throws Exception {
        try(RandomAccessFile in=new RandomAccessFile(file,"r")){
            boxes(in,in.length(),0,output);
        }
    }
    private static boolean boxes(RandomAccessFile in,long limit,int depth,MatroskaTiming.Chapter output)throws Exception{
        for(int n=0;n<8192 && limit-in.getFilePointer()>=8;n++){
            long start=in.getFilePointer();
            long size=in.readInt()&0xffffffffL;
            int type=in.readInt();
            if(size==1)size=in.readLong();
            if(size==0)size=limit-start;
            if(size<in.getFilePointer()-start || size>limit-start)throw new IOException();
            long end=start+size;
            if((depth==0 && type==0x6d6f6f76) || (depth==1 && type==0x75647461)){
                if(boxes(in,end,depth+1,output))return true;
            }else if(depth==2 && type==0x6368706c){
                if(end-in.getFilePointer()<5)throw new IOException();
                int version=in.readInt()>>>24;
                if(version==1)in.readInt();
                if(version>1 || in.getFilePointer()>=end)throw new IOException();
                int count=in.readUnsignedByte();
                for(int i=0;i<count;i++){
                    if(end-in.getFilePointer()<9)throw new IOException();
                    long ticks=in.readLong();
                    byte[] text=new byte[in.readUnsignedByte()];
                    if(ticks<0 || text.length>end-in.getFilePointer())throw new IOException();
                    in.readFully(text);
                    output.add(ticks/1e7,0,new String(text,StandardCharsets.UTF_8));
                }
                return true;
            }
            in.seek(end);
        }
        return false;
    }
}
