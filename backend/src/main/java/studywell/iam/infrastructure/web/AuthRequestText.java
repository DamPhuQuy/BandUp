package studywell.iam.infrastructure.web;

import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

// Keep invalid credentials on the same validation path as missing fields.
public final class AuthRequestText extends ValueDeserializer<String> {

    @Override
    public String deserialize(
        JsonParser parser,
        DeserializationContext context
    ) throws JacksonException {
        if (parser.hasToken(JsonToken.VALUE_STRING))
            return parser.getString();
        parser.skipChildren();
        return "";
    }

    @Override
    public String getNullValue(DeserializationContext context) {
        return "";
    }
}
