"""Create the local schema and amenity indexes without migration history."""

from hdbms.models.records import AMENITIES
from hdbms.models.schema import Base


def initialise_relational(connection):
    Base.metadata.create_all(connection)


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
                    "source_id": {"bsonType": ["int", "long"], "minimum": 1},
                    "type": {"enum": ["Feature"]},
                    "geometry": {
                        "bsonType": "object",
                        "required": ["type", "coordinates"],
                        "properties": {
                            "type": {"enum": ["Point"]},
                            "coordinates": {
                                "bsonType": "array",
                                "minItems": 2,
                                "maxItems": 2,
                                "items": {
                                    "bsonType": ["double", "int", "long"]
                                },
                            },
                        },
                    },
                    "properties": {
                        "bsonType": "object",
                        "required": required_props,
                        "properties": {
                            key: {"bsonType": "string", "minLength": 1}
                            for key in required_props
                            if key != "OBJECTID"
                        },
                    },
                },
            }
        }
        if name not in db.mongo.list_collection_names():
            db.mongo.create_collection(name, validator=validator)
        else:
            db.mongo.command("collMod", name, validator=validator)
        db.mongo[name].create_index("source_id", unique=True)
        db.mongo[name].create_index([("geometry", "2dsphere")])
