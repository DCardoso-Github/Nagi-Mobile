package local.nagi.immersao;

import java.util.Arrays;

/** Mono PCM to 40-ms log power. Keep presentation gaps and bound memory on long videos. */
final class SpeechLevels {
    private int[] levels = new int[15000];
    private int current = -1, count, rate;
    private double low, high, lowAlpha, highAlpha, sum;

    void accept(int frame, int hz, int sample) {
        if(frame < 0) return;
        int index = (int)(frame * 25L / hz);
        if(index >= 21600 * 25 || index < current) return;
        if(index != current) {
            finish();
            if(index >= levels.length) levels = Arrays.copyOf(levels, Math.max(index+1, levels.length*2));
            if(index > current+1) high = low = 0;
            current = index;
            sum = 0;
            count = 0;
        }
        if(hz != rate) {
            rate = hz;
            lowAlpha = 1 - Math.exp(-2 * Math.PI * 160 / hz);
            highAlpha = 1 - Math.exp(-2 * Math.PI * 3400 / hz);
        }
        low += lowAlpha * (sample - low);
        high += highAlpha * (sample - low - high);
        sum += high * high;
        count++;
    }

    private void finish() {
        if(count > 0) levels[current] = (int)Math.round(10*Math.log10(1 + sum/count));
    }

    int[] result() {
        finish();
        return Arrays.copyOf(levels,current+1);
    }
}
