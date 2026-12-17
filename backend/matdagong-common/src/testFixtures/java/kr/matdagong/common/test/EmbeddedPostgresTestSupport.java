package kr.matdagong.common.test;

import com.zaxxer.hikari.HikariDataSource;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.sql.Connection;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

/**
 * DB 테스트(*IntegrationTest)의 공통 바탕입니다. 테스트 클래스마다 빈 DB를 하나 준비하고 그 모듈의 Flyway 마이그레이션
 * (classpath:db/migration 아래 place 또는 community 폴더)을 모두 적용합니다. 테스트끼리 데이터가 섞이지 않도록 각 테스트 클래스는
 * {@code @BeforeEach}에서 {@link #truncate(String)}로 쓰는 테이블을 비웁니다.
 *
 * <p>빈 DB는 보통 embedded PostgreSQL을 띄워 만듭니다(CI). 회사 PC는 관리자 권한 셸에서 PostgreSQL이 뜨지 않고 권한을 낮춰
 * 다시 실행하는 것도 그룹 정책이 막으므로(2026-12-15), 환경 변수 TEST_DB_URL이 있으면 그 원격 테스트 전용 DB(Neon의
 * matdagong_test, 개발 DB와 분리)의 모듈별 스키마(TEST_DB_SCHEMA)를 씁니다. 원격은 마이그레이션이 느려(30초쯤) 테스트 실행마다
 * 한 번만 스키마를 지우고 새로 만들며, 마이그레이션이 넣은 기본 데이터(취향 태그 목록 등)는 옆 스키마(이름_seed)에 복사해 둡니다.
 * 그 뒤 테스트 클래스마다 모든 테이블을 비우고 기본 데이터를 되돌려 갓 마이그레이션한 DB와 같게 시작합니다. 이 변수는 루트
 * build.gradle이 .env를 읽어 넣으며, 개발 DB를 가리키게 되면 넣지 않습니다.
 */
public abstract class EmbeddedPostgresTestSupport {
    private static final Duration LOCK_WAIT_TIMEOUT = Duration.ofSeconds(10);
    private static final long LOCK_POLL_MILLIS = 20;

    protected static EmbeddedPostgres postgres;
    protected static DataSource dataSource;
    protected static JdbcTemplate jdbc;

    /** 원격 테스트 DB 연결입니다. 테스트 실행(JVM) 동안 한 번 만들어 모든 테스트 클래스가 함께 씁니다. */
    private static HikariDataSource externalDataSource;

    /** 마이그레이션이 기본 데이터를 넣은 테이블(만든 순서)입니다. 테스트 클래스마다 _seed 스키마에서 되돌립니다. */
    private static List<String> seedTables = List.of();

    @BeforeAll
    protected static void startEmbeddedDatabase() throws IOException {
        String externalUrl = System.getenv("TEST_DB_URL");
        if (externalUrl != null && !externalUrl.isBlank()) {
            useExternalDatabase(externalUrl, System.getenv("TEST_DB_SCHEMA"));
            return;
        }
        postgres = EmbeddedPostgres.start();
        dataSource = postgres.getPostgresDatabase();
        jdbc = new JdbcTemplate(dataSource);
        Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .load()
                .migrate();
    }

    /**
     * 처음이면 모듈 스키마를 지우고 새로 만들어 마이그레이션한 뒤 기본 데이터를 복사해 두고, 이미 했으면 모든 테이블을 비우고 기본
     * 데이터를 되돌립니다. Neon은 연결 설정의 기본 스키마(currentSchema)를 무시하므로 연결마다 search_path를 직접 정합니다.
     */
    private static void useExternalDatabase(String url, String schema) {
        if (schema == null || !schema.matches("test_[a-z_]+")) {
            throw new IllegalStateException("테스트 스키마 이름은 test_로 시작해야 합니다.");
        }
        if (externalDataSource == null) {
            HikariDataSource pool = new HikariDataSource();
            pool.setJdbcUrl(url);
            pool.setUsername(System.getenv("TEST_DB_USERNAME"));
            pool.setPassword(System.getenv("TEST_DB_PASSWORD"));
            pool.setMaximumPoolSize(6);
            pool.setConnectionInitSql("SET search_path TO " + schema);
            String seed = schema + "_seed";
            new JdbcTemplate(pool)
                    .execute("DROP SCHEMA IF EXISTS " + schema + " CASCADE; DROP SCHEMA IF EXISTS " + seed
                            + " CASCADE; CREATE SCHEMA " + schema + "; CREATE SCHEMA " + seed);
            Flyway.configure()
                    .dataSource(pool)
                    .schemas(schema)
                    .locations("classpath:db/migration")
                    .load()
                    .migrate();
            externalDataSource = pool;
            dataSource = pool;
            jdbc = new JdbcTemplate(pool);
            seedTables = referencedFirst(
                    schema,
                    schemaTables(schema).stream()
                            .filter(table -> Boolean.TRUE.equals(
                                    jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM " + table + ")", Boolean.class)))
                            .toList());
            seedTables.forEach(table -> jdbc.execute("CREATE TABLE " + seed + "." + table + " AS TABLE " + table));
            return;
        }
        List<String> tables = schemaTables(schema);
        if (!tables.isEmpty()) jdbc.execute("TRUNCATE " + String.join(", ", tables) + " RESTART IDENTITY CASCADE");
        for (String table : seedTables) {
            jdbc.execute(
                    "INSERT INTO " + table + " OVERRIDING SYSTEM VALUE SELECT * FROM " + schema + "_seed." + table);
        }
        resetSequences(schema);
    }

    /**
     * 외래 키로 가리켜지는 테이블이 먼저 오도록 순서를 다시 매깁니다(만든 순서는 그대로 두고 앞 테이블을 가리키는 것만 뒤로). 나중
     * 마이그레이션이 만든 표를 앞선 표가 가리킬 수 있어(예: V2 taste_tag_groups를 V1 taste_tags가 가리킴) 만든 순서만으로는 되돌릴 때
     * 외래 키에 걸립니다.
     */
    private static List<String> referencedFirst(String schema, List<String> tables) {
        Map<String, Set<String>> references = new HashMap<>();
        jdbc.query(
                """
                SELECT child.relname AS child, parent.relname AS parent FROM pg_constraint fk
                JOIN pg_class child ON child.oid = fk.conrelid
                JOIN pg_class parent ON parent.oid = fk.confrelid
                JOIN pg_namespace n ON n.oid = child.relnamespace
                WHERE fk.contype = 'f' AND n.nspname = ? AND child.oid <> parent.oid
                """,
                rs -> {
                    references
                            .computeIfAbsent(rs.getString("child"), key -> new HashSet<>())
                            .add(rs.getString("parent"));
                },
                schema);
        List<String> ordered = new ArrayList<>();
        Set<String> pending = new LinkedHashSet<>(tables);
        while (!pending.isEmpty()) {
            String next = pending.stream()
                    .filter(table -> references.getOrDefault(table, Set.of()).stream()
                            .noneMatch(parent -> pending.contains(parent)))
                    .findFirst()
                    .orElseThrow(() -> new IllegalStateException("기본 데이터 테이블의 외래 키가 돌고 있어요: " + pending));
            ordered.add(next);
            pending.remove(next);
        }
        return ordered;
    }

    /** 스키마의 테이블을 만든 순서로 돌려줍니다(Flyway 기록 제외). */
    private static List<String> schemaTables(String schema) {
        return jdbc.queryForList(
                """
                SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = ? AND c.relkind = 'r' AND c.relname <> 'flyway_schema_history'
                ORDER BY c.oid
                """,
                String.class,
                schema);
    }

    /** 기본 데이터를 되돌린 뒤 일련번호가 그 다음부터 이어지도록 맞춥니다. */
    private static void resetSequences(String schema) {
        jdbc.queryForList(
                        """
                        SELECT format('SELECT setval(%L, COALESCE((SELECT max(%I) FROM %I), 0) + 1, false)',
                                      s.oid::regclass::text, a.attname, t.relname)
                        FROM pg_class s
                        JOIN pg_namespace n ON n.oid = s.relnamespace
                        JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a', 'i')
                        JOIN pg_class t ON t.oid = d.refobjid
                        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
                        WHERE s.relkind = 'S' AND n.nspname = ?
                        """,
                        String.class, schema)
                .forEach(jdbc::execute);
    }

    @AfterAll
    protected static void stopEmbeddedDatabase() throws IOException {
        if (postgres != null) postgres.close();
        postgres = null;
    }

    /** 여러 테이블은 쉼표로 이어 적습니다. 참조하는 하위 테이블도 함께 비웁니다. */
    protected static void truncate(String tables) {
        jdbc.execute("TRUNCATE " + tables + " CASCADE");
    }

    /**
     * 확인과 저장 사이에 다른 요청이 끼어드는 동시성 상황을 순서대로 재현합니다. 다른 트랜잭션에서 uncommitted를 실행해
     * 커밋하지 않은 채 두고, call을 다른 스레드에서 시작해 그 행을 기다리기 시작하면(잠금 대기) 다른 트랜잭션을 커밋합니다.
     * call이 기다리지 않고 끝나도 그대로 결과를 돌려주므로, 기다렸는지가 아니라 결과를 단언합니다.
     *
     * @return call의 결과. call이 던진 실행 중 예외는 그대로 다시 던집니다.
     */
    protected static <T> T callBlockedByUncommitted(Consumer<JdbcTemplate> uncommitted, Supplier<T> call)
            throws Exception {
        try (Connection connection = dataSource.getConnection()) {
            connection.setAutoCommit(false);
            uncommitted.accept(new JdbcTemplate(new SingleConnectionDataSource(connection, true)));
            CompletableFuture<T> result = CompletableFuture.supplyAsync(call);
            awaitLockWaitOrDone(result);
            connection.commit();
            try {
                return result.get(LOCK_WAIT_TIMEOUT.toSeconds(), TimeUnit.SECONDS);
            } catch (ExecutionException exception) {
                if (exception.getCause() instanceof RuntimeException cause) throw cause;
                throw exception;
            }
        }
    }

    private static void awaitLockWaitOrDone(CompletableFuture<?> result) throws InterruptedException {
        long deadline = System.nanoTime() + LOCK_WAIT_TIMEOUT.toNanos();
        while (!result.isDone() && System.nanoTime() < deadline) {
            Integer waiting = jdbc.queryForObject(
                    "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()",
                    Integer.class);
            if (waiting != null && waiting > 0) return;
            Thread.sleep(LOCK_POLL_MILLIS);
        }
    }
}
