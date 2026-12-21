#!/bin/bash
# 从 Freesound 下载柴柴的叫声（全部 CC0），剪成 0.4～2 秒的短声，音量调温和。
# 用法：bash tools/做叫声.sh dogs/shiba/sounds
# 需要 curl、ffmpeg（带 libmp3lame），能访问 cdn.freesound.org。
# 生成 *.mp3、sounds.json（事件 → 文件表，程序自动读取）和 来源.txt。
set -e; O=${1:-dogs/shiba/sounds}; W=$(mktemp -d); mkdir -p "$O"
while read f id up a b g; do
  [ -f $W/$id.mp3 ] || curl -fsSL --retry 3 -A Mozilla/5.0 https://cdn.freesound.org/previews/$((id/1000))/${id}_$up-hq.mp3 -o $W/$id.mp3
  d=$(awk "BEGIN{print $b-$a}"); fo=$(awk "BEGIN{print $d-0.12}")
  ffmpeg -v error -y -i $W/$id.mp3 -ac 1 -ar 44100 -af "atrim=$a:$b,asetpts=PTS-STARTPTS,highpass=f=90,afade=t=in:d=0.02,afade=t=out:st=$fo:d=0.12,volume=${g}dB" -codec:a libmp3lame -b:a 96k "$O/$f.mp3" </dev/null
done <<'L'
woof1 583142 3403708 0 1.45 -8.0
woof2 273689 3450800 0.66 1.22 -13.5
woof3 819516 17744772 1.14 1.48 -4.7
whine1 350593 6433555 0 0.75 -16.9
whine2 462660 9159316 0.45 1.3 -5.7
whine3 462660 9159316 3.8 4.85 -16.0
pant1 827433 71257 0 1.22 -3.1
pant2 841349 71257 0 2.0 -10.8
yawn1 827660 71257 0 1.1 -16.5
yawn2 826022 71257 0 1.4 -17.4
snore1 560058 12494634 0 1.6 3.3
snore2 346319 6290213 4.6 5.6 -8.3
sniff1 528939 3302313 0.6 1.42 7.1
sniff2 427169 8343580 0 1.4 9.1
shake1 827540 71257 0 1.1 -10.1
shake2 435368 1738686 0 1.05 6.5
shake3 547569 12254323 0.3 2.15 3.1
lick1 499493 10823298 2.68 3.95 0.6
eat1 398730 5923045 0 0.42 6.2
eat2 456366 8812224 0.06 1.64 -3.4
L
cat > "$O/sounds.json" <<'J'
{"woof":["woof1.mp3","woof2.mp3","woof3.mp3"],"whine":["whine1.mp3","whine2.mp3","whine3.mp3"],"happy":["whine2.mp3","pant2.mp3"],"pant":["pant1.mp3","pant2.mp3"],"yawn":["yawn1.mp3","yawn2.mp3"],"snore":["snore1.mp3","snore2.mp3"],"sniff":["sniff1.mp3","sniff2.mp3"],"shake":["shake1.mp3","shake2.mp3","shake3.mp3"],"lick":["lick1.mp3"],"eat":["eat1.mp3","eat2.mp3"]}
J
cat > "$O/来源.txt" <<'T'
全部来自 Freesound，许可证 CC0（http://creativecommons.org/publicdomain/zero/1.0/），作品页 https://freesound.org/s/编号/
woof1 583142 AntumDeluge / woof2 273689 RICHERlandTV / woof3 819516 WhyNickk
whine1 350593 AustinXYZ / whine2、whine3 462660 Breviceps
pant1 827433 qubodup / pant2 841349 qubodup
yawn1 827660 qubodup / yawn2 826022 qubodup
snore1 560058 Isaroru / snore2 346319 nielstii
sniff1 528939 fthgurdy / sniff2 427169 Caap
shake1 827540 qubodup / shake2 435368 giddster / shake3 547569 PicklesSuck
lick1 499493 JohanCapek
eat1 398730 Anthousai / eat2 456366 Bon_Vivant_Pictures
T
echo "done → $O"
