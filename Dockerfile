# 맛다공 API 서버 이미지입니다. 먼저 루트에서 `./gradlew :matdagong-api:bootJar`로 실행 jar를 만든 뒤 빌드합니다(dagong-auth와 같은 방식).
# DB·인증 서버 주소 같은 설정은 이미지에 넣지 않고 실행할 때 환경 변수로 줍니다(.env.example의 이름 그대로).
# 화면(frontend)은 이 이미지에 들어 있지 않습니다. 어디서 내줄지는 운영 서버를 정할 때 함께 정합니다(docs/roadmap.md 출시 준비).
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY backend/matdagong-api/build/libs/matdagong.jar app.jar
EXPOSE 4845
ENTRYPOINT ["java","-jar","/app/app.jar"]
