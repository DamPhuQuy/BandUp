package studywell.iam.infrastructure.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;

import org.bouncycastle.crypto.generators.SCrypt;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

@Component
public class NodeScryptPasswordEncoder implements PasswordEncoder {

    private static final int N = 1 << 15;
    private static final int R = 8;
    private static final int P = 3;
    private static final SecureRandom RANDOM = new SecureRandom();

    @Override
    public String encode(CharSequence rawPassword) {
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        byte[] hash = SCrypt.generate(
            rawPassword.toString().getBytes(StandardCharsets.UTF_8),
            salt,
            N,
            R,
            P,
            32
        );
        return ("scrypt$" +
            N +
            "$" +
            R +
            "$" +
            P +
            "$" +
            HexFormat.of().formatHex(salt) +
            "$" +
            HexFormat.of().formatHex(hash));
    }

    @Override
    public boolean matches(CharSequence rawPassword, String encodedPassword) {
        try {
            String[] parts = encodedPassword.split("\\$", -1);
            if (parts.length != 6 || !"scrypt".equals(parts[0]))
                return false;
            int n = Integer.parseInt(parts[1]);
            int r = Integer.parseInt(parts[2]);
            int p = Integer.parseInt(parts[3]);
            if (n < 2 ||
                n > 1 << 17 ||
                (n & (n - 1)) != 0 ||
                r < 1 ||
                r > 16 ||
                p < 1 ||
                p > 8 ||
                128L * n * r > 64L * 1024 * 1024)
                return false;
            byte[] salt = HexFormat.of().parseHex(parts[4]);
            byte[] expected = HexFormat.of().parseHex(parts[5]);
            if (salt.length != 16 || expected.length == 0 || expected.length > 128)
                return false;
            byte[] actual = SCrypt.generate(
                rawPassword.toString().getBytes(StandardCharsets.UTF_8),
                salt,
                n,
                r,
                p,
                expected.length
            );
            return MessageDigest.isEqual(actual, expected);
        } catch (Exception exception) {
            return false;
        }
    }
}
