// Calibration is real output time, independent of playback rate and chart/audio offsets.
export const validCalibration=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1000;
export function clickPlaybackTime(time:number,anchorTime:number,anchorPosition:number,rate:number,offsetMs:number){
 if(!validCalibration(offsetMs)||!Number.isFinite(rate)||rate<=0)throw new RangeError('発音補正は±1000ms、再生速度は正の有限数で指定してください。');
 return anchorTime+(time-anchorPosition)/rate+offsetMs/1000;
}
export function clickWindow(position:number,duration:number,rate:number,offsetMs:number,scheduledUntil:number){
 if(!validCalibration(offsetMs))throw new RangeError('発音補正は±1000msで指定してください。');
 const shifted=position-offsetMs/1000*rate;
 return {lower:Math.max(shifted,scheduledUntil),end:Math.min(duration,Math.max(position,shifted)+.12*rate)};
}
