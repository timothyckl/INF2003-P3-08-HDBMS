"""Create the local schema and amenity indexes without migration history."""

from sqlalchemy import text
from sqlalchemy.schema import AddConstraint

from hdbms.database.locations import refresh_station_summary
from hdbms.models.records import AMENITIES, STATION_SUMMARY
from hdbms.models.schema import LANGUAGE_LINK, Base

POSITIVE_ID = {"bsonType": ["int", "long"], "minimum": 1}
NAME = {"bsonType": "string", "minLength": 1}
# A GeoJSON position: longitude, then latitude.
POSITION = {
    "bsonType": "array",
    "minItems": 2,
    "maxItems": 2,
    "items": {"bsonType": ["double", "int", "long"]},
}
# One station: a name, at least one exit, and one point per exit.
STATION_SUMMARY_VALIDATOR = {
    "$jsonSchema": {
        "bsonType": "object",
        "required": ["_id", "name", "exits", "geometry"],
        "properties": {
            "name": NAME,
            "exits": {
                "bsonType": "array",
                "minItems": 1,
                "items": {
                    "bsonType": "object",
                    "required": ["source_id", "exit_code"],
                    "properties": {
                        "source_id": POSITIVE_ID,
                        "exit_code": NAME,
                    },
                },
            },
            "geometry": {
                "bsonType": "object",
                "required": ["type", "coordinates"],
                "properties": {
                    "type": {"enum": ["MultiPoint"]},
                    "coordinates": {
                        "bsonType": "array",
                        "minItems": 1,
                        "items": POSITION,
                    },
                },
            },
        },
    }
}


def initialise_relational(connection):
    Base.metadata.create_all(connection)
    # create_all skips indexes added to a table that already exists.
    for table in Base.metadata.sorted_tables:
        for index in table.indexes:
            index.create(connection, checkfirst=True)
    if connection.dialect.name == "postgresql":
        _link_languages(connection)


def _link_languages(connection):
    """Fill and link the language lookup in a database made before it."""
    connection.execute(
        text(
            "INSERT INTO language (language_code) "
            "SELECT DISTINCT language_code FROM school_language "
            "ON CONFLICT DO NOTHING"
        )
    )
    linked = connection.scalar(
        text(
            "SELECT count(*) FROM pg_constraint WHERE conname = :name "
            "AND conrelid = 'school_language'::regclass"
        ),
        dict(name=LANGUAGE_LINK),
    )
    if not linked:
        link = next(
            item
            for item in Base.metadata.tables[
                "school_language"
            ].foreign_key_constraints
            if item.name == LANGUAGE_LINK
        )
        connection.execute(AddConstraint(link))


def configure_databases(db):
    with db.engine.begin() as connection:
        initialise_relational(connection)
    for name in AMENITIES:
        required_props = ["OBJECTID"] + (
            ["NAME"]
            if name == "hawker_centres"
            else ["STATION_NA", "EXIT_CODE"]
        )
        validator = {
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["source_id", "type", "geometry", "properties"],
                "properties": {
                    "source_id": POSITIVE_ID,
                    "type": {"enum": ["Feature"]},
                    "geometry": {
                        "bsonType": "object",
                        "required": ["type", "coordinates"],
                        "properties": {
                            "type": {"enum": ["Point"]},
                            "coordinates": POSITION,
                        },
                    },
                    "properties": {
                        "bsonType": "object",
                        "required": required_props,
                        "properties": {
                            key: NAME
                            for key in required_props
                            if key != "OBJECTID"
                        },
                    },
                },
            }
        }
        _validate(db.mongo, name, validator)
        db.mongo[name].create_index("source_id", unique=True)
        db.mongo[name].create_index([("geometry", "2dsphere")])
    # $out keeps an existing collection's validator when it rebuilds it.
    _validate(db.mongo, STATION_SUMMARY, STATION_SUMMARY_VALIDATOR)
    refresh_station_summary(db.mongo)


def _validate(mongo, name, validator):
    """Create the collection with its validator, or update the validator."""
    if name not in mongo.list_collection_names():
        mongo.create_collection(name, validator=validator)
    else:
        mongo.command("collMod", name, validator=validator)
