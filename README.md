# 수술 중 ECG 판독 도구 (Intraoperative ECG adjudication)

연구용 10초 ECG 판독 웹 도구입니다. **서버가 없고, 어떤 데이터도 전송하지 않습니다.**

- 페이지는 Content-Security-Policy `connect-src 'none'`으로 네트워크 통신이 차단되어 있습니다.
- 본 판독용 ECG 그림은 각 기관 PC의 폴더에서 브라우저로 직접 열며(업로드 없음), 판독 결과는 그 PC에 CSV로 저장됩니다.
- 이 저장소에는 공개 데이터로 만든 **연습 예시**만 들어 있습니다.

## 사용
1. 판독자 번호(r1/r2)를 고릅니다.
2. **연습**: 공개 VitalDB 수술 ECG를 전문의 정답과 비교하며 판독 기준을 맞춥니다.
3. **본 판독**: 안내받은 판독 패키지 폴더(`manifest.json` + `strips/`)를 고르고 판독 → `labels_r1.csv` 저장.
   - 단축키: `0` 정상, `1` 잡음, `2` AF, `3` PVC, `4` PAC, `U` 애매함, `Enter` 다음, `←` 이전
   - 진행 상황은 브라우저에 자동 저장되어 중간에 닫았다가 이어서 할 수 있습니다.

## 연습 데이터 출처
- VitalDB Arrhythmia Database (Eun et al., PhysioNet, 2026), https://physionet.org/content/vitaldb-arrhythmia/
- VitalDB (Lee HC et al., Scientific Data, 2022), https://vitaldb.net

연구용 도구이며 진료 판단에 쓰지 않습니다.
