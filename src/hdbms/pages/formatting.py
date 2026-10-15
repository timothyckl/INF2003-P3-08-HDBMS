"""Shared table and selection labels."""


def display_labels(frame):
    labels = {
        "resale_id": "Transaction ID",
        "registration_month": "Month",
        "blk_no": "Block",
        "floor_area_sqm": "Floor area (m²)",
        "resale_price": "Resale price (S$)",
        "price_per_sqm": "Price per m² (S$)",
        "distance_metres": "Geographical distance (m)",
        "mean_price": "Mean price (S$)",
        "median_price": "Median price (S$)",
        "mean_price_per_sqm": "Mean price per m² (S$)",
    }
    return frame.rename(
        columns={
            column: labels.get(column, column.replace("_", " ").capitalize())
            for column in frame.columns
        }
    )


def transaction_label(record):
    return (
        f"#{record['resale_id']} · {record['blk_no']} "
        f"{record['street_name']} · {record['registration_month']}"
    )
