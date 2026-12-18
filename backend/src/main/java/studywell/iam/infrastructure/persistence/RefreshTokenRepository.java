package studywell.iam.infrastructure.persistence;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;

import studywell.iam.domain.model.RefreshToken;

interface RefreshTokenRepository extends JpaRepository<RefreshToken, String> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    RefreshToken findByTokenHash(String tokenHash);

    @Transactional
    @Modifying
    @Query("""
        update RefreshToken t set t.revokedAt = :now where t.revokedAt is null and t.familyId = (
            select r.familyId from RefreshToken r where r.tokenHash = :digest
        )
        """)
    void revokeByDigest(String digest, long now);

    @Transactional
    @Modifying
    @Query("""
        update RefreshToken t set t.revokedAt = :now
        where t.familyId = :family and t.revokedAt is null
        """)
    void revokeFamily(String family, long now);
}
