# 가계부

정적 웹앱 + Supabase(로그인·DB). 이 폴더만 저장소에 올립니다.
가계부 데이터(엑셀, 가져오기 JSON, 백업 파일)는 **올리지 않습니다**.

## Supabase 설정 (한 번만)

1. https://supabase.com 에서 가입하고 새 프로젝트를 만듭니다 (지역은 Seoul 권장).
2. SQL Editor에 `supabase.sql` 내용을 붙여넣고 실행합니다.
3. Authentication → Users에서 본인 계정을 하나 추가합니다 (Auto Confirm 선택). 여기서 정한 비밀번호가 가계부 비밀번호입니다.
4. Authentication의 가입 설정에서 **Allow new users to sign up** 을 끕니다.
5. 프로젝트의 URL과 publishable(anon) 키를 `config.js`에 넣습니다. secret / service_role 키는 넣지 않습니다.

## 처음 데이터 넣기

앱에 로그인한 뒤 설정 → 가져오기에서 `import.json`을 선택합니다.
