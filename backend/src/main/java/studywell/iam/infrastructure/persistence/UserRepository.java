package studywell.iam.infrastructure.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import studywell.iam.application.port.IamRepository.Account;
import studywell.iam.domain.model.UserAccount;

interface UserRepository extends JpaRepository<UserAccount, String> {
    Account findByEmail(String email);

    @Query("""
        select u from UserAccount u where u.id = :id and exists (
            select 1 from RefreshToken t where t.userId = u.id and t.familyId = :family
            and t.revokedAt is null and t.expiresAt > :now
        )
        """)
    UserAccount findActive(String id, String family, long now);
}
