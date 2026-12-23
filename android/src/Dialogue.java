package local.nagi.immersao;

/** Overlap-add dialogue mask. Pack the mono sum and stereo difference in one
 * complex FFT. Attenuate wide music, stationary bins and sub-bass smoothly.
 * No time stretching, hard gate, network calls or source modifications. */
final class Dialogue {
    private static final int N = 1024, H = N/2;
    private final double[] win=new double[N], cos=new double[H], sin=new double[H];

    Dialogue() {
        for(int i=0;i<N;i++) win[i]=Math.sin(Math.PI*(i+.5)/N);
        for(int i=0;i<H;i++){
            cos[i]=Math.cos(2*Math.PI*i/N);
            sin[i]=Math.sin(2*Math.PI*i/N);
        }
    }
    private void fft(double[] x,double[] y,boolean inverse) {
        for(int i=1,j=0;i<N;i++){
            int bit=H;
            while((j&bit)!=0){ j^=bit;bit>>=1; }
            j^=bit;
            if(i<j){
                double a=x[i];x[i]=x[j];x[j]=a;
                a=y[i];y[i]=y[j];y[j]=a;
            }
        }
        for(int h=1;h<N;h*=2){
            int stride=H/h;
            for(int base=0;base<N;base+=2*h)for(int j=0;j<h;j++){
                int u=base+j,v=u+h;
                double c=cos[j*stride],s=inverse?sin[j*stride]:-sin[j*stride];
                double a=c*x[v]-s*y[v],b=s*x[v]+c*y[v];
                x[v]=x[u]-a;y[v]=y[u]-b;
                x[u]+=a;y[u]+=b;
            }
        }
    }

    int process(short[] mono,short[] side,int length,int rate) {
        double[] x=new double[N],y=new double[N],gain=new double[H+1],floor=new double[H+1];
        double[] previous=new double[H],input=new double[H];
        int peak=0;
        for(int base=-H;base<length;base+=H){
            for(int j=0;j<N;j++){
                int p=base+j;
                // The previous hop has already been written. Cache only the overlap.
                double sample=j<H?input[j]:(p<length?mono[p]:0);
                if(j>=H)input[j-H]=sample;
                x[j]=sample*win[j];
                y[j]=(side!=null && p>=0 && p<length ? side[p]:0)*win[j];
            }
            fft(x,y,false);
            for(int k=0;k<=H;k++){
                int r=(N-k)%N;
                double a=(x[k]+x[r])*.5,b=(y[k]-y[r])*.5;
                double c=(y[k]+y[r])*.5,d=(x[r]-x[k])*.5;
                double level=a*a+b*b,wide=c*c+d*d, hz=k*(double)rate/N;
                double spatial=.26+.74*level/(level+2.5*wide+1);
                floor[k]+=(level-floor[k])*(level<floor[k]?.22:.012);
                double steady=1-.56*Math.min(1,floor[k]/(level+1));
                double band=hz/Math.hypot(hz,140);
                band*=band;
                if(hz>6800)band*=Math.max(.32,6800/hz);
                if(hz>1200 && hz<4300)band*=1.12;
                double target=spatial*steady*band;
                gain[k]=base<0?target:.42*gain[k]+.58*target;
                x[r]=x[k]=a*gain[k];y[k]=b*gain[k];y[r]=-y[k];
            }
            fft(x,y,true);
            for(int j=0;j<H;j++){
                int p=base+j;
                if(p>=0 && p<length){
                    int v=(int)Math.round(previous[j]+x[j]*win[j]/N);
                    mono[p]=(short)Math.max(-32767,Math.min(32767,v));
                    peak=Math.max(peak,Math.abs((int)mono[p]));
                }
                previous[j]=x[j+H]*win[j+H]/N;
            }
        }
        return peak;
    }
}
